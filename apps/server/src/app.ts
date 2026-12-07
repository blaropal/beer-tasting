import fs from 'node:fs';
import path from 'node:path';
import fastifyStatic from '@fastify/static';
import Fastify, {
  type FastifyError,
  type FastifyInstance,
  type FastifyServerOptions,
} from 'fastify';
import { apiError } from '@beer/shared';
import type { Config } from './config.ts';
import type { Db } from './db/client.ts';
import type { CreateRoomDeps } from './domain/rooms.ts';
import { ProductImages } from './catalog/productImages.ts';
import type { FetchLike } from './catalog/vinbudin.ts';
import { registerCatalogRoutes } from './http/catalog.ts';
import { registerCreatorRoutes } from './http/creator.ts';
import { registerHealthRoutes } from './http/health.ts';
import { registerImageRoutes } from './http/images.ts';
import { registerPairRoutes } from './http/pair.ts';
import { registerRoomRoutes } from './http/rooms.ts';
import { FailureLimiter } from './rateLimit.ts';
import { commandHandlers, type CommandHandlers } from './realtime/commands.ts';
import { RoomHub } from './realtime/hub.ts';
import { attachSockets } from './realtime/socket.ts';

export type AppDeps = {
  config: Config;
  db: Db;
  /** Test seams; production uses the defaults. */
  now?: () => number;
  createRoomDeps?: CreateRoomDeps;
  handlers?: CommandHandlers;
  /** Used to download product photos from vinbudin.is. */
  imageFetch?: FetchLike;
};

function loggerOptions(config: Config): FastifyServerOptions['logger'] {
  if (config.env === 'test') return false;
  if (config.env === 'development') {
    return { level: config.logLevel, transport: { target: 'pino-pretty' } };
  }
  return { level: config.logLevel };
}

export async function buildApp({
  config,
  db,
  now,
  createRoomDeps,
  handlers = commandHandlers,
  imageFetch,
}: AppDeps): Promise<FastifyInstance> {
  const app = Fastify({ logger: loggerOptions(config), trustProxy: config.trustProxy });

  // Uniform error shape (DESIGN.md §10.1).
  app.setErrorHandler<FastifyError>((err, request, reply) => {
    const status = err.statusCode ?? 500;
    if (status >= 500) {
      request.log.error({ err }, 'request failed');
      return reply.code(status).send(apiError('INTERNAL', 'Internal server error'));
    }
    return reply.code(status).send(apiError('VALIDATION', err.message));
  });

  // Wrong creator passcodes: 5 per minute per IP (DESIGN.md §9.1).
  const passcodeLimiter = new FailureLimiter({ max: 5, windowMs: 60_000, ...(now && { now }) });
  // Wrong room passwords: 10 per minute per IP and room (DESIGN.md §9.3).
  const passwordLimiter = new FailureLimiter({ max: 10, windowMs: 60_000, ...(now && { now }) });
  // Wrong or expired pairing codes: 10 per minute per IP.
  const pairLimiter = new FailureLimiter({ max: 10, windowMs: 60_000, ...(now && { now }) });
  const { creatorPasscode } = config;
  const hub = new RoomHub(db);

  registerHealthRoutes(app, db);
  registerCatalogRoutes(app, db);
  registerImageRoutes(
    app,
    new ProductImages({
      dir: config.imageCacheDir,
      log: app.log,
      ...(imageFetch && { fetch: imageFetch }),
    }),
  );
  registerCreatorRoutes(app, { creatorPasscode, passcodeLimiter });
  registerRoomRoutes(app, {
    db,
    hub,
    creatorPasscode,
    passcodeLimiter,
    passwordLimiter,
    ...(createRoomDeps && { createRoomDeps }),
    ...(now && { now }),
  });
  registerPairRoutes(app, { db, hub, limiter: pairLimiter, ...(now && { now }) });
  attachSockets(app, { db, hub, handlers, ...(now && { now }) });

  const webDist = config.webDistPath;
  const serveSpa = webDist !== undefined && fs.existsSync(path.join(webDist, 'index.html'));
  if (serveSpa) {
    await app.register(fastifyStatic, { root: webDist, wildcard: false });
  }

  app.setNotFoundHandler((request, reply) => {
    const isApi = request.url === '/api' || request.url.startsWith('/api/');
    if (serveSpa && !isApi && request.method === 'GET') {
      // Client-side routes (/join, /room/…) all load the SPA shell.
      return reply.sendFile('index.html');
    }
    return reply
      .code(404)
      .send(apiError('NOT_FOUND', `Route ${request.method} ${request.url} not found`));
  });

  return app;
}

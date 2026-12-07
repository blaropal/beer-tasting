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
import { registerHealthRoutes } from './http/health.ts';

export type AppDeps = {
  config: Config;
  db: Db;
};

function loggerOptions(config: Config): FastifyServerOptions['logger'] {
  if (config.env === 'test') return false;
  if (config.env === 'development') {
    return { level: config.logLevel, transport: { target: 'pino-pretty' } };
  }
  return { level: config.logLevel };
}

export async function buildApp({ config, db }: AppDeps): Promise<FastifyInstance> {
  const app = Fastify({ logger: loggerOptions(config) });

  // Uniform error shape (DESIGN.md §10.1).
  app.setErrorHandler<FastifyError>((err, request, reply) => {
    const status = err.statusCode ?? 500;
    if (status >= 500) {
      request.log.error({ err }, 'request failed');
      return reply.code(status).send(apiError('INTERNAL', 'Internal server error'));
    }
    return reply.code(status).send(apiError('VALIDATION', err.message));
  });

  registerHealthRoutes(app, db);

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

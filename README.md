# Beer Tasting

Group beer tasting app. A host runs the tasting on a shared screen while tasters score each beer on their phones.

The design and implementation plan is in [docs/DESIGN.md](docs/DESIGN.md). Read it before changing behaviour.

## Requirements

- Node.js 24 (see `.nvmrc`)
- pnpm 10 (`npm install -g pnpm@10`)

## Getting started

```sh
pnpm install
pnpm dev        # API on :3000, web on :5173 (also reachable from phones on the LAN)
```

Open http://localhost:5173. To join from a phone on the same Wi-Fi, open the dashboard using the **Network** address Vite prints (e.g. `http://192.168.x.x:5173`): the join QR code uses whatever address the dashboard was opened with. Vite proxies `/api` and `/socket.io` to the server. In development, the SQLite database is created at `apps/server/data/beer-tasting.db`.

## Scripts

| Command                            | What it does                                                    |
| ---------------------------------- | --------------------------------------------------------------- |
| `pnpm dev`                         | Run server and web in watch mode                                |
| `pnpm test`                        | Run all Vitest suites                                           |
| `pnpm typecheck`                   | Type-check every package                                        |
| `pnpm lint` / `pnpm format`        | ESLint / Prettier                                               |
| `pnpm check`                       | Format check, lint, typecheck and tests (run before committing) |
| `pnpm build`                       | Build the web app to `apps/web/dist`                            |
| `pnpm start`                       | Run the server (set `WEB_DIST_PATH` to serve the built web app) |
| `pnpm db:generate --name <change>` | Generate a migration after editing the Drizzle schema           |

## Layout

```
apps/web         React SPA (dashboard, taster portal, create flow)
apps/server      Fastify API + Socket.IO, SQLite via Drizzle
packages/shared  Schemas, types and domain logic shared by both
docs/            Design document
```

## Server configuration

Configuration comes from environment variables (see `apps/server/src/config.ts`). In development, an optional `apps/server/.env` file is loaded.

| Variable           | Default                  | Notes                               |
| ------------------ | ------------------------ | ----------------------------------- |
| `PORT`             | `3000`                   |                                     |
| `HOST`             | `0.0.0.0`                |                                     |
| `DATABASE_PATH`    | `./data/beer-tasting.db` | Relative to `apps/server`           |
| `WEB_DIST_PATH`    | unset                    | e.g. `../web/dist` to serve the SPA |
| `TRUST_PROXY`      | `false`                  | `true` behind a proxy (Fly.io)      |
| `CATALOG_SYNC`     | `on`                     | `off` to skip the Vínbúðin download |
| `CREATOR_PASSCODE` | unset                    | When set, required to create rooms  |
| `LOG_LEVEL`        | `info`                   |                                     |

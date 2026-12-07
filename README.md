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
| `IMAGE_CACHE_DIR`  | `./data/images`          | Background-free product photos      |
| `CREATOR_PASSCODE` | unset                    | When set, required to create rooms  |
| `LOG_LEVEL`        | `info`                   |                                     |

## End-to-end tests

```sh
pnpm exec playwright install chromium   # once
pnpm e2e                                # builds the web app, starts the server on :4173, runs e2e/
E2E_SCREENSHOTS=some/folder pnpm e2e    # also saves a screenshot of every screen
```

## Docker

```sh
docker build -t beer-tasting .
docker run -p 8080:8080 -v beer-data:/data -e CREATOR_PASSCODE=secret beer-tasting
```

The image serves the web app and the API on port 8080. It stores the database in `/data/beer-tasting.db` and nightly copies in `/data/backups` (the last 7).

## Deploying to Fly.io

One-time setup (requires the [Fly CLI](https://fly.io/docs/flyctl/install/) and a Fly account):

```sh
fly launch --no-deploy --copy-config     # pick an app name; keeps fly.toml (region arn, 1 machine)
fly volumes create data --size 1 --region arn
fly secrets set CREATOR_PASSCODE=...      # omit to let anyone create tastings
fly deploy
fly scale count 1                         # exactly one machine: sockets + SQLite live in one process
```

Afterwards:

- **Automatic deploys:** add a `FLY_API_TOKEN` repository secret (`fly tokens create deploy`). `.github/workflows/deploy.yml` then deploys every green push to `main`.
- **Avoid deploying during a tasting.** A deploy restarts the server. Phones reconnect by themselves, but everyone sees "Reconnecting…" for a moment.
- **Backups:** check that Fly's daily volume snapshots are on (`fly volumes list`, then `fly volumes snapshots list <id>`). The in-app backups in `/data/backups` live on the same volume, so they don't protect against losing the volume itself.

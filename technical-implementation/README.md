# Technical Implementation

Michael Falujo

PostgreSQL, an Express API and a React/TypeScript client for the professor's property and sponsor examples. These are classroom records, not verified listings or financial offers.

From the repository root, run `cd technical-implementation` before the commands below.

## Run with Docker

1. Copy `.env.example` to `.env` and replace the local password placeholder. Keep `.env` private.
2. Run `docker compose up --build -d`.
3. Run `docker compose ps` and `curl -i http://localhost:5000/health`.
4. Open `http://localhost:3000`. Search by minimum price and property type, open a property, and toggle its favorite button.

`docker compose down` stops the development stack without deleting its named database volume. Restart with `docker compose up -d`. The seed runs when a new empty database volume is created; it does not overwrite existing records.

The production configuration is `docker compose -f docker-compose.prod.yml up --build -d`, available at `http://localhost:8080`. It builds the API and static client separately; NGINX forwards `/api` requests to the API service.

## Source and checks

- `shared/types.ts`: property, sponsor and filter types with response validation.
- `server/db/init.sql`: the professor's three properties and sponsor; repeatable seed and basic constraints.
- `server/src/`: database health, parameterized property filters and sponsor API.
- `client/src/`: semantic cards, sponsored banner, labeled filters, result announcements, favorites and recovery states.
- `client/Dockerfile*`, `server/Dockerfile*`: development and production builds.

With Node 24 and npm installed:

```sh
npm ci
npm run install:all
npm run lint
npm run typecheck
npm test
npm run build
```

For a local API without Docker, set `DATABASE_URL` in the private root `.env`, then run `npm --prefix server run dev`. In another terminal, run `npm --prefix client run dev`.

The repository workflow `.github/workflows/technical-implementation.yml` runs this project's source checks and prepared Docker/accessibility checks. The new workflow has not run yet. See `EVIDENCE.md` for actual results and remaining verification.

Local browser checks passed for keyboard navigation, filters, favorites and responsive layout from 320 to 1280 pixels. Image descriptions were corrected to match the professor's sample photos. Docker, screen-reader, hosted deployment and required review checks remain pending.

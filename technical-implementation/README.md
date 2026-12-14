# Technical Implementation

Michael Falujo

PostgreSQL, an Express API and a React/TypeScript client for the professor's property and sponsor examples. These are classroom records, not verified listings or financial offers.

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

The GitHub workflow runs source checks when this folder is used as a repository root. It has not run remotely. See `EVIDENCE.md` for actual results and remaining verification.

Local browser checks passed for keyboard navigation, filters, favorites and responsive layout from 320 to 1280 pixels. Image descriptions were corrected to match the professor's sample photos. The required ChatGPT/Gemini source reviews and resulting regression tests are recorded in `EVIDENCE.md`. Docker, screen-reader, mounted hot reload, peer review and project sign-off remain pending.

The project is reviewed in [PR 19](https://github.com/mfalujo23/neighborhood-listing-platform/pull/19) under `technical-implementation/`. This source ZIP runs from its own root.

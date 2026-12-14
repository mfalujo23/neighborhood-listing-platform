# Technical Implementation

Michael Falujo

PostgreSQL, an Express API and a React/TypeScript client using the professor's three property examples and sponsor. These are classroom records, not verified listings or financial offers.

## Run

1. Copy `.env.example` to `.env` and replace the password placeholder. Keep `.env` private.
2. Run `docker compose up --build -d`.
3. Check `docker compose ps` and `curl -i http://localhost:5000/health`.
4. Open `http://localhost:3000`.

Search by minimum price and property type. Property heading links open details; Back, Forward and direct links are supported. Closing details keeps the search filters. The separate Save button stores favorites.

`docker compose down` stops development without deleting its named database volume. Restart with `docker compose up -d`. The repeatable seed preserves existing records.

For production, run `docker compose -f docker-compose.prod.yml up --build -d` and open `http://localhost:8080`. NGINX forwards `/api` requests to the API container. The API and client run as non-root users.

## Source checks

With Node 24 and npm:

```sh
npm ci
npm run install:all
npm run lint
npm run typecheck
npm test
npm run build
```

For local development without Docker, set `DATABASE_URL` in the private root `.env`. Run `npm --prefix server run dev` and `npm --prefix client run dev` in separate terminals.

The source contains shared response contracts, parameterized filters, validation, accessible cards/forms, loading and error recovery, and development/production Docker configurations.

The GitHub workflow checks source, production containers, data persistence, accessibility thresholds and development hot reload. The container runner is restricted to an isolated GitHub Linux project. See [EVIDENCE.md](EVIDENCE.md) for exact results, source versions and remaining human checks.

The work is in [PR 19](https://github.com/mfalujo23/neighborhood-listing-platform/pull/19) under `technical-implementation/`. This source ZIP runs from its own root.

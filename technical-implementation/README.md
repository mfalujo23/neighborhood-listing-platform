# Security & Production Hardening Audit
# Chaos & Resilience Testing

Michael Falujo

This Express, PostgreSQL and React application preserves the professor's three sample properties and sponsor. These are classroom records, not verified offers.

Only inaccurate image descriptions were corrected to match the sample photos. The shared client passed local browser checks for keyboard navigation, filters, favorites and responsive layout; the hardened Docker security and recovery checks passed in GitHub. The real screen-reader test remains pending.

## Run

Run these commands from `technical-implementation/` in this repository.

With Node 24 and npm, run `npm ci`, `npm run install:all`, `npm run lint`, `npm run typecheck`, `npm test` and `npm run build`.

For Docker, run `node tools/create-local-env.mjs` once. It creates private random database and admin credentials without printing them or overwriting an existing `.env`. Keep that file out of Git and attachments.

Run `docker compose -f docker-compose.prod.yml up --build -d`, then `docker compose -f docker-compose.prod.yml ps`. Open `http://localhost:8080`. The API uses `http://localhost:5000`. Both ports bind only to this computer. PostgreSQL and Redis have no published ports and share a private data network. The API uses `node`; the static client uses unprivileged NGINX.

Development uses `docker compose up --build -d` and port 3000. `docker compose -f docker-compose.prod.yml down` stops production without deleting named data volumes. Restart with `up -d`; do not add `-v` when preserving data.

## Security and recovery

- Helmet protects API responses; NGINX also sets static-page headers.
- CORS admits the configured frontend origin and requests without Origin; other origins receive 403.
- API requests are limited to 100 per 15 minutes. Sync allows five requests per hour and requires a private admin key. Forwarded IP headers are not trusted; users behind one local proxy share its allowance.
- Filters are validated, SQL uses parameters and returns at most 50 properties. JSON is limited to 10 KB. Sync accepts no user-supplied feed URL or payload.
- Listing failures retain the page and filters with an alert and Retry Connection button. Broken photos use the required gray SVG in a 16:9 box, retain the original alt text and add an unavailable-photo description.
- BullMQ uses three total attempts, with 2-second and 4-second waits before retries. Failed jobs are retained. Writes use one transaction; failures and empty responses do not delete existing listings.

`RESO_API_BASE_URL` accepts only the local classroom fixture in this version. No licensed MLS/RESO endpoint or token was supplied or tested. A real feed needs a separately verified authorized adapter.

See `EVIDENCE.md` for the passing run and remaining requirements. `DRILLS.md` explains how to reproduce the checks.

The Security and Chaos workflow runs the source checks and bounded Docker drills in a new GitHub runner project. It saves sanitized logs, browser screenshots, queue timing and full Lighthouse/axe reports. It checks only that temporary stack, not Vercel or Supabase. Run 49389621743 passed; the source and tested merge commits are recorded in `EVIDENCE.md`.

Whole-repository Git-history confirmation remains unresolved because inherited signing/encryption material needs review. A clean source folder does not clear earlier history. No history was rewritten. The real operator/observer screen-reader tasks also remain pending.

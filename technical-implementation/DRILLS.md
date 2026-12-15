# Container checks

Michael Falujo

Run only against this local classroom stack. These commands reproduce the checks; the completed December 14 CI results and unfinished human test are recorded in `EVIDENCE.md`.

## Security

After creating private `.env` and starting production, run:

```sh
docker compose -f docker-compose.prod.yml exec -T api whoami
docker compose -f docker-compose.prod.yml exec -T client whoami
docker compose -f docker-compose.prod.yml ps
curl -i http://localhost:5000/health
curl -I -H "Origin: https://evil-hacker-site.com" http://localhost:5000/api/properties
curl -i "http://localhost:5000/api/properties?minPrice=-500"
```

Expect `node` and `nginx`, no published database/Redis ports, `nosniff` and `SAMEORIGIN`, no `X-Powered-By`, hostile-origin 403 without allow-origin, and invalid-filter 400. On Windows use `curl.exe`.

Restart the API to clear the fixed-window count, then run:

```sh
for i in {1..105}; do curl -s -o /dev/null -w "%{http_code}\n" http://localhost:5000/api/properties; done | tail -n 5
```

The final five status codes should be 429. The invalid-price response should be `{"error":"Invalid minPrice parameter."}`. The CI runner executes actual curl processes, checks the first 100 successes and final five rejections, and makes one additional HEAD request to verify Retry-After. It saves commands and actual output in `ci-results/curl-terminal.txt`, plus `curl-security.json` and `curl-rate-limit.json`. These files are generated during the run; a passing source test alone does not establish a production-container result.

Before publishing, run `git ls-files .env` and `git log -S "postgres_secure_pass" -p`. Empty output covers those particular checks only. Review other secret patterns separately. Coordinate rotation and history cleanup before any shared-history rewrite.

## Database recovery

1. Open `http://localhost:8080`; confirm three cards.
2. Run `docker compose -f docker-compose.prod.yml stop db`.
3. Change a filter; confirm the retained page, alert and keyboard-reachable Retry Connection. Check for unhandled browser errors.
4. Run `docker compose -f docker-compose.prod.yml start db`; wait for health.
5. Tab to Retry Connection and press Enter without refreshing; confirm cards return.

## Broken photo

Change only `prop-101`'s `image_url` to `https://broken-domain.invalid/missing-house.jpg` in this classroom database. Verify Property Photo Unavailable, its accessible description and 16:9 dimensions. Restore the exact original URL from `server/db/init.sql`; verify the photo returns.

## Controlled upstream failure

1. In private `.env`, set `ENABLE_CLASSROOM_SYNC=true` and `RESO_API_BASE_URL=http://controlled-upstream:5050/fail`. Keep the private random admin key.
2. Run `docker compose -f docker-compose.prod.yml --profile chaos up -d`.
3. POST locally to `/api/admin/trigger-sync` with private `x-admin-api-key`. Do not include the key in screenshots, shared logs or source.
4. Inspect `docker compose -f docker-compose.prod.yml logs --timestamps api`. Record three attempts, waits of about 2 and 4 seconds, and the final failure. Compare property records before and after.
5. Run `docker compose -f docker-compose.prod.yml exec -T api node dist/server/src/ingestion/inspectQueue.js` to inspect the retained failure.
6. Restore `RESO_API_BASE_URL=http://controlled-upstream:5050/properties`, recreate the API, trigger once and verify recovery. Disable classroom sync afterward.

This is a controlled local service, not a real RESO feed. Its successful fixture reproduces the supplied three properties. Three total attempts means two retries, matching the assignment's 2/4-second pass criteria.

## Screen-reader defense

Use Narrator, NVDA or VoiceOver with a real operator and observer. Hide the screen and complete the five tasks in `EVIDENCE.md`. Record actual announcements and fixes. Keep results unfinished until those observations exist.

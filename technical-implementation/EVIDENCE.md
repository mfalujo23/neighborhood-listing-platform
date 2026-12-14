# Security & Production Hardening Audit - Assignment
# Chaos & Resilience Testing ("Break the System") - Assignment

Michael Falujo

Verified December 14, 2026 in temporary GitHub runner containers using the professor's sample records.

- Source: `3bd16ae33ea5f5875fc7aab9eb19af390e1f4033`.
- Tested PR merge: `9de1e764e556b610ea403e6db961ccef04ccf7d9`.
- [Passing run](https://github.com/mfalujo23/neighborhood-listing-platform/actions/runs/49389621743).
- [Saved reports and screenshots](evidence/ci-49389621743/).

## Security verification

| Check | Actual result |
| --- | --- |
| Lint, types and builds | Passed. API/security/ingestion: 25 tests; client: 21 tests; report evaluators: 9 tests. |
| Non-root users | API: `node`; client: `nginx`. |
| Database and Redis | No published ports; both use the private internal network. |
| Headers and CORS | `nosniff`, `SAMEORIGIN`, no `X-Powered-By`; allowed origin 200, blocked origin 403. |
| Validation and guard | Five invalid filters: 400; missing/wrong admin key: 401; arbitrary sync input: 400; oversized JSON: 413. |
| Public rate limit | 100 allowed requests, followed by five 429 responses. |
| Admin rate limit | Five allowed requests, followed by 429. |
| Credentials | Fresh random CI credentials were masked and removed; none were committed. |
| Targeted Git checks | No tracked root/nested `.env`; no commit matched `postgres_secure_pass`. These searches do not clear the entire history. |

The actual HTTP probes used Node fetch and assertions. Container users were checked with `whoami`. The separate evidence ZIP includes the original GitHub terminal-log screenshot.

Whole-repository history review remains incomplete because inherited signing/encryption material needs review. No shared history was rewritten.

## Chaos & Resilience Drill Log

| Check | Actual result |
| --- | --- |
| Database disconnect | The database container stopped. The browser retained the header and filters and showed Service Temporarily Unavailable. |
| Keyboard recovery | After the database restarted, Tab and Enter activated Retry Connection. Three cards returned without a page reload. |
| Broken photo | A temporary invalid URL displayed the gray SVG with the original alt text and an unavailable-photo description. The 16:9 box stayed aligned with neighboring cards. |
| Photo restoration | The original URL and rendered image returned. |
| Browser errors | No unhandled error was recorded during the controlled faults. |
| Upstream HTTP 500 | Three actual BullMQ attempts; observed waits were 2.142 and 4.021 seconds. The failed job remained in Redis; database rows were unchanged. |
| Sync recovery | Restoring the local fixture completed a three-record sync. The earlier failed job remained available. |
| Database recreation | A marker, three properties and one sponsor survived container recreation in the named volume. |
| Cleanup | Only this new CI project's containers and volumes were removed. |

The upstream failure came from the local classroom fixture. No licensed RESO feed, Vercel or Supabase service was changed or tested by this run.

## Accessibility

Full Lighthouse and axe reports are saved with the run. Lighthouse accessibility scored 100. Axe reported zero violations and one incomplete color-contrast rule affecting three heart glyphs. The original report is unchanged. A separate image/source review checked the visible Save labels and specified normal/hover colors at 17.93:1 and 14.23:1; see `contrast-review.json` and its W3C reference.

The required real operator/observer screen-reader test remains unfinished:

| Task | Result |
| --- | --- |
| Landmark navigation | Pending real observation. |
| Filter labels and submit control | Pending real observation. |
| Sponsored label and CTA | Pending real observation. |
| Property price, title, address and facts | Pending real observation. |
| Favorite toggle announcement | Pending real observation. |

## Required review process

ChatGPT and Google AI Studio (Gemini 4 Hydrogen) reviewed the shared frontend. Prompts and responses are in `evidence/model-reviews/`. These were source reviews, not executed tests.

Accepted heading-first dialog focus, keyboard/Escape handling, stable Save labels, visible failures and persistent status messages. The rubric requires real heading links, so the earlier button suggestion was replaced with fragment links supporting direct load, Back/Forward and Close. A filtered-out detail link now resolves through the existing approved API. Focus returns after the page has rendered. Chaos keeps the original image alt text with its required SVG fallback.

Earlier local receipts remain as dated checkpoints. Current container results are the run and reports listed above; no participant or screen-reader result is invented.

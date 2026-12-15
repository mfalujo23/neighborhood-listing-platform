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

The first run used Node fetch and `whoami`. The [repeat run](https://github.com/mfalujo23/neighborhood-listing-platform/actions/runs/49429741052/job/152151746228) also checked HTTP responses with curl.

The two Git checks above cover this branch only.

## Chaos & Resilience Drill Log

[Container test log](https://github.com/mfalujo23/neighborhood-listing-platform/actions/runs/49429741052/job/152151746228) · [Reproduction steps](DRILLS.md) · [Screenshots from the first run](evidence/ci-49389621743/)

| Test | Observed result |
| --- | --- |
| Database disconnected | The header and filters stayed visible. The page showed “Service Temporarily Unavailable.” |
| Database restarted | Tab reached Retry Connection. Enter restored three listings without a reload. |
| Broken image | The gray fallback kept the original description, 16:9 proportions and alignment. Restoring the original URL brought the photo back. |
| HTTP 500 from the test feed | The worker tried three times, waiting 2.061 and 4.018 seconds. Redis kept the failed job and the property records did not change. |
| Feed restored | All three sample properties synced. No unhandled browser error occurred. |

### Terminal output

Source `50d544f` · Run `49429741052`

```text
2026-12-15T00:33:40.3688491Z PASS: Actual database outage, keyboard recovery and broken-image fallback
2026-12-15T00:33:40.3689869Z {"databaseStoppedAndRestored":true,"browserChecks":6,"keyboardRetryWithoutReload":true,"svgFallbackRatio":"16:9","originalAltPreserved":true,"originalUrlRestored":true}
2026-12-15T00:34:03.3872498Z PASS: BullMQ controlled HTTP 500 retries and retained failure
2026-12-15T00:34:03.3873653Z {"totalAttempts":3,"observedRetryWaitsMs":[2061,4018],"failedJobRetained":true,"reason":"UPSTREAM_HTTP_500","jobId":"6","rowsUnchanged":true,"upstream":"Isolated controlled-upstream service, HTTP 500; no real RESO feed.","recoveryCompleted":true,"recoveryCount":3}
2026-12-15T00:34:09.9731879Z PASS: Sample data and named volume survive database recreation
2026-12-15T00:34:21.0156108Z PASS: Docker accessibility thresholds
```

### Screen reader test

December 15, 2026. Individual check with Windows Narrator in Chrome, keyboard only, local build with the course sample data. The first test of the shared address format read “space” between parts of the address. The card and dialog now use one text string. Narrator read the full address without the extra words.

| Task | What Narrator announced | Individual result | Paired result |
| --- | --- | --- | --- |
| Landmarks | Featured Real Estate, heading level 1. Property search filters, search landmark. Sponsored Content, complementary landmark. | Pass | Pending |
| Filters | Min Price and Property Type were named combo boxes. Search properties was a button. | Pass | Pending |
| Sponsor | Sponsored came before the headline. Check Eligibility named Pacific Coast Mortgage and said the link opens in a new tab. | Pass | Pending |
| First home | $1,250,000. Mid-Century Modern Villa, heading level 3. 1428 Elm Avenue, Pasadena, CA 91104. 3 beds, 2 baths, 2,100 sqft. Each fact was read once. | Pass | Pending |
| Favorite | Save 1428 Elm Avenue to favorites, toggle button. Space changed off to on. Pressing Space again restored off. | Pass | Pending |

The paired test requires one teammate to use the keyboard with the screen covered and another to record the announcements and results.

### Keyboard recovery

In the December 15 browser test, a failed retry moved focus to Properties. Tab returned to Retry Connection. When the search recovered, Tab reached the first home. Retrying the sponsor moved focus to its status, then Tab reached Check Eligibility.

The [tests](client/src/test/AccessibilityReview.test.tsx) cover retry behavior and address formatting.

### Browser checks

On December 15, Tab reached both filters, Search, Reset, the sponsor link, the listing link and Save in order. Space changed the favorite from off to on. It stayed on after a reload. The combined $1,000,000 minimum and Condo filters returned zero homes. Reset restored all three. These checks verified browser behavior only.

Lighthouse scored 100 for accessibility. Axe found zero violations and left one contrast check open. The [contrast review](evidence/ci-49389621743/contrast-review.json) measured 17.93:1 normally and 14.23:1 on hover.

## Required review process

ChatGPT and Google AI Studio (Gemini 4 Hydrogen) reviewed the shared frontend. Prompts and responses are in `evidence/model-reviews/`. These were source reviews, not executed tests.

Accepted heading-first dialog focus, keyboard/Escape handling, stable Save labels, visible failures and persistent status messages. The rubric requires real heading links, so the earlier button suggestion was replaced with fragment links supporting direct load, Back/Forward and Close. A filtered-out detail link now resolves through the existing approved API. Focus returns after the page has rendered. Chaos keeps the original image alt text with its required SVG fallback.

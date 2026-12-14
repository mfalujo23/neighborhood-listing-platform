# Technical Implementation Evidence

Michael Falujo

Checked December 14, 2026.

| Check | Actual result |
| --- | --- |
| TypeScript, API and client | Passed. |
| Strict source lint | Passed with zero warnings. |
| API tests | 11 passed using an actual loopback Express server and disposable PGlite PostgreSQL. |
| Client tests | 15 passed in jsdom/React Testing Library. |
| API production compilation | Passed. |
| Vite production build | Passed; generated JavaScript and CSS are recorded in `client/evidence/build.txt`. |
| Earlier local browser checkpoint | Keyboard focus, details dialog, favorites, combined filters and empty results passed. Corrected grid showed 3 columns at 1280px, 2 at 768px and 1 at 375/320px, without horizontal overflow. |
| Sample image descriptions | Four descriptions corrected after viewing the linked photos; the browser confirmed the corrected labels and loaded images. |
| Dependency audit | npm reported zero vulnerabilities for the final root, API and client dependency sets. This is a dependency advisory check, not a full security audit. |

The API tests verify seed repeatability, database constraints, health, combined filters, empty results, rejected malformed input, sponsor mapping and safe failures. Client tests cover loaded, empty, invalid and failed responses; retry; filter/URL behavior; favorites; and dialog keyboard focus. Exact client command results and hashes are in `client/evidence/client-verification.json`.

The first local HTTP test attempt was blocked by the execution sandbox. The same tests passed after loopback access was allowed. These are local checks, not hosted or Docker results.

## Required checks still pending

- Container build/startup, network health, mounted hot reload and volume persistence have not been executed. The prepared GitHub workflow adds bounded Docker smoke, persistence and accessibility checks; results remain pending until it runs.
- Actual screen-reader announcements and broken-image fallback dimensions remain unchecked. Local browser results are in `evidence/browser-verification.json`.
- Lighthouse and axe execution inside Docker, peer review and production deployment/sign-off remain pending. Scanner CI is prepared, not yet verified by a workflow run.

No participant testing, partner contribution or completed deployment is claimed.

## Implementation decisions

- Kept the professor's sample records and URLs, correcting only four inaccurate image descriptions after viewing the photos. The page identifies the records as classroom examples.
- The first preview had no responsive grid because Tailwind looked for configuration in the launch directory. Explicit configuration paths and relative content paths fixed it; the failed and corrected observations are retained in `evidence/`.
- Used one shared contract, parameterized queries, safe errors and response validation.
- Kept shared source inside each Docker build context and used the correct compiled API entry path.
- Used a same-origin `/api` proxy so browser requests work with Docker service names without exposing database settings to the client.
- Replaced the tutorial's vulnerable Vite/Vitest tooling with patched compatible versions. The initial install reported six advisories; the final install reported none. React 18 and Tailwind 3 remain as in the tutorial.

AI assistance was used to prepare code and tests. Accepted changes are listed above; unchecked casts, raw database error exposure and unsupported test/deployment claims were rejected. ChatGPT and Gemini source reviews were completed. Their prompts, responses and decision notes are being added to this draft; they are not runtime or screen-reader test results.

The latest source review corrected semantic controls, labels and focus behavior. Fifteen client tests, types, lint and build passed; see `evidence/review-change-checks.json`. The latest browser evidence update and the first Docker workflow run are pending.

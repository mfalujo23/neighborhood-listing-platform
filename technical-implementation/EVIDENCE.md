# Technical Implementation Evidence

Michael Falujo

Checked December 14, 2026.

| Check | Actual result |
| --- | --- |
| TypeScript, API and client | Passed. |
| Strict source lint | Passed with zero warnings. |
| API tests | 11 passed using an actual loopback Express server and disposable PGlite PostgreSQL. |
| Client tests | 15 passed in jsdom/React Testing Library, including review-fix regressions. |
| API production compilation | Passed. |
| Vite production build | Passed; generated JavaScript and CSS are recorded in `client/evidence/build.txt`. |
| Local browser | Keyboard focus, details dialog, favorites, combined filters and empty results passed. Corrected grid showed 3 columns at 1280px, 2 at 768px and 1 at 375/320px, without horizontal overflow. |
| Sample image descriptions | Four descriptions corrected after viewing the linked photos; the browser confirmed the corrected labels and loaded images. |
| Dependency audit | npm reported zero vulnerabilities for the final root, API and client dependency sets. This is a dependency advisory check, not a full security audit. |

The API tests verify seed repeatability, database constraints, health, combined filters, empty results, rejected malformed input, sponsor mapping and safe failures. Client tests cover loaded, empty, invalid and failed responses; retry; filter/URL behavior; favorites; and dialog keyboard focus. Exact client command results and hashes are in `client/evidence/client-verification.json`.

The first local HTTP test attempt was blocked by the execution sandbox. The same tests passed after loopback access was allowed. These are local checks, not hosted or Docker results.

## Required checks still pending

- Docker is not installed at the checked standard path or available on PATH. Container build/startup, network health, mounted hot reload and volume persistence have not been executed.
- Actual screen-reader announcements and broken-image fallback dimensions remain unchecked. Local browser results are in `evidence/browser-verification.json`.
- Lighthouse and axe audits inside Docker, their CI integration, peer review and project sign-off remain pending.

No participant testing, partner contribution or completed deployment is claimed.

## Implementation decisions

- Kept the professor's sample records and URLs, correcting only four inaccurate image descriptions after viewing the photos. The page identifies the records as classroom examples.
- The first preview had no responsive grid because Tailwind looked for configuration in the launch directory. Explicit configuration paths and relative content paths fixed it; the failed and corrected observations are retained in `evidence/`.
- Used one shared contract, parameterized queries, safe errors and response validation.
- Kept shared source inside each Docker build context and used the correct compiled API entry path.
- Used a same-origin `/api` proxy so browser requests work with Docker service names without exposing database settings to the client.
- Replaced the tutorial's vulnerable Vite/Vitest tooling with patched compatible versions. The initial install reported six advisories; the final install reported none. React 18 and Tailwind 3 remain as in the tutorial.

## Required AI reviews

ChatGPT and Google AI Studio (Gemini 4 Hydrogen) reviewed the supplied frontend source on December 14, 2026. These were source reviews, not executed tests or screen-reader sessions. The exact prompts and responses are in `evidence/model-reviews/`.

The corrected client then passed actual local browser checks: Space opened details at the heading; Tab reached Close; Escape worked after a backdrop click and restored the property button; Save stayed consistent in both states. At 320×480 pixels the dialog opened at its heading without horizontal overflow. The earlier resize attempt and successful narrow retest are recorded in `evidence/model-fixes-browser.json`.

| Finding | Decision and verification |
| --- | --- |
| Modal trigger and focus | Replaced the fake link with a dialog button. Focus starts at the heading; document-level Tab/Escape work after focus leaves the dialog. Closing returns to main if filtering removed the original button. Regression tests passed. |
| Labels and image failure | Kept the visible favorite label as Save with `aria-pressed`, used paragraphs for property addresses, and exposed the actual unavailable-photo message. Tests passed. |
| Status messages | Kept sponsor/storage status regions mounted and used one property-failure alert, with Retry outside it. Failure/recovery tests passed. |
| Reset and saved state | Reset uses one callback. Removed read-only truncation that could silently lose favorites after reload. Existing filter/storage tests passed. |

Rejected canceling a pending filter when opening details because it could leave draft filters inconsistent with the URL/results; the focus fallback handles the detached button instead. Kept the required 300ms debounce, Search button, stretched card target and working React 18 `inert` behavior. Optional decorative border/focus styling changes were unnecessary for these fixes.

AI assistance was used to prepare code and tests.

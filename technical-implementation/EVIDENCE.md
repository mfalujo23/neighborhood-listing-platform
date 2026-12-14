# Security & Production Hardening Audit
# Chaos & Resilience Testing

Michael Falujo

Local source checks: December 14, 2026.

| Check | Observed result |
| --- | --- |
| API and client TypeScript | Passed. |
| Strict source lint | Passed with no warnings. |
| API, security and ingestion tests | 25 passed against temporary loopback HTTP servers and disposable PGlite databases. |
| Client tests | 21 passed in jsdom/React Testing Library, including heading-link and review-fix regressions. |
| API compilation and client production build | Passed. |
| Shared client in the Technical preview | Keyboard, filters, favorites and corrected responsive layout passed at 320, 375, 768 and 1280 pixels. This was not a browser test of the hardened backend or containers. |
| Dependency audit | npm reported zero vulnerabilities in the installed sets; this is not a full security audit. |

Security tests checked headers, blocked origins, invalid filters, 100 allowed requests then five 429 responses, five admin requests then a 429, missing/wrong keys, oversized JSON and safe queue errors.

The initial preview grid failure was fixed by using explicit Tailwind configuration paths. Four image descriptions were corrected after viewing the professor's sample photos; the seeds and matching fixture use the same corrected descriptions. The Technical preview confirmed the labels and loaded images. Browser receipts in `evidence/` retain the initial failure and corrected results.

## Chaos & Resilience Drill Log

| Check | Observed result |
| --- | --- |
| Controlled upstream HTTP 500 | An actual local server returned 500; sync rejected it and all disposable database rows stayed unchanged. |
| Invalid, duplicate and oversized responses | Rejected before writes. |
| Empty upstream | Existing rows stayed unchanged. |
| Failed transaction | A later invalid update rolled back the whole batch, including an earlier valid update. |
| Client outage/retry | Mocked HTTP test passed: loaded cards, later 503 alert with filters retained, then keyboard retry restored cards. This is not a stopped-container test. |
| Broken/repaired image | Component tests check the original alt text, visible SVG failure message, accessible unavailable description and recovery after a repaired URL. Rendered fallback dimensions remain to be checked. |
| BullMQ retries | Settings verified by unit test. Actual Redis execution, 2/4-second timing and failed-job retention evidence remain pending. |
| Docker database disconnect/restart | Pending container execution and browser observation. |

### Screen-reader defense

Automated DOM tests do not replace the required real operator and observer.

| Required task | Result |
| --- | --- |
| Landmark navigation | Pending. |
| Filter labels and submit control | Pending. |
| Sponsored label and CTA announcement | Pending. |
| Property price, title, address and facts | Pending. |
| Favorite toggle announcement | Pending. |

### Other required evidence

- Docker build/startup, API/client `whoami`, network isolation and container curl/rate-limit checks remain pending.
- This stack is prepared on a separate repository branch. Its Docker workflow has not yet run. Targeted checks found no tracked root/nested `.env` and no commits matching `postgres_secure_pass`; those searches do not confirm the entire history. Whole-repository Git-history confirmation remains unresolved because inherited signing/encryption material needs review; a clean new source folder does not clear that history. No history was rewritten.
- Private credentials are generated only when `tools/create-local-env.mjs` runs; none are included here.
- No real RESO feed, hosted deployment, human test or team contribution is claimed.

The prepared workflow uses only a new GitHub runner Compose project, randomized temporary credentials and the professor's sample records. It will collect actual headers, origin/input/rate checks, private-network inspection, stopped-database browser retry, image fallback, BullMQ retry timing and full Lighthouse/axe reports. These checks remain pending until that run succeeds; Technical Implementation's earlier container result is not evidence for this hardened version.

Exact source hashes and local command results are in `evidence/hardening-local-verification.json` and `client/evidence/client-verification.json`.

## Shared client review corrections

ChatGPT and Google AI Studio (Gemini 4 Hydrogen) reviewed the shared frontend source on December 14, 2026. The exact prompts/responses are in `evidence/model-reviews/`; these reviews did not execute tests or inspect the hardened backend.

Accepted heading-first dialog focus, document-level Tab/Escape, focus fallback after filtering removes the trigger, consistent Save labels, plain property addresses, visible photo-failure text, persistent status messages and a single failure announcement. Reset now uses one callback; saved favorites are no longer silently truncated only when read. Regression tests passed.

Chaos requires the original image alt text to remain intact. For this assignment, the fallback therefore uses the required gray SVG, keeps the original `alt`, and adds an accessible unavailable-photo description. This specific requirement takes priority over the general suggestion to remove the image description; both the failure and original description remain available.

The shared client was retested in the Technical preview: keyboard dialog controls, Escape after lost focus, consistent Save labels and a 320×480 dialog passed. `evidence/model-fixes-browser.json` preserves the earlier resize attempt and successful narrow retest. This is not a browser test of the hardened backend or a screen-reader result.

Kept the required debounce and Search button, stretched card target and working React 18 `inert` behavior. Did not cancel pending filters when opening a dialog because that could leave the form inconsistent with the URL/results. Decorative border/focus suggestions were optional and left unchanged.

The rubric requires heading links. Property titles now link to real fragments, open on direct load and follow browser Back/Forward; closing clears the fragment. This replaces the earlier button interpretation. The final local type, strict-lint, build and 21-client-test results are in `evidence/heading-links-verification.json`.

# Technical Implementation

Michael Falujo

[Earlier source and container checks](https://github.com/mfalujo23/neighborhood-listing-platform/actions/runs/49622950807) · [Jest results](evidence/jest-result.json) · [Container reports](evidence/ci/49389216033/)

## Verified results

| Check | Result |
| --- | --- |
| Source and build | Lint, TypeScript, 11 API tests, 20 Vitest tests, two Jest tests and production builds passed. |
| API and database | PostgreSQL and the API passed health checks. The client received three properties and one sponsor. Records survived database restart and container recreation. |
| Hot reload | Changing the heading updated the open page without reloading it. Restoring the source restored the heading. |
| Keyboard | Enter opened the first home at the dialog heading. Tab and Shift+Tab kept focus inside. Escape returned it to the listing link. Space changed the favorite without opening details. Its new state survived a reload. |
| Filters | A $1,000,000 minimum and Condo produced zero matches. Reset returned three listings and cleared the filter URL. |
| Accessibility | Lighthouse scored 100. Axe found no violations. The [manual contrast check](evidence/contrast-review.json) resolved one incomplete rule at 17.93:1 normally and 14.23:1 on hover. |

The December 15 [Jest tests](client/src/test/PropertyDetails.jest.tsx) use React Testing Library. Run `npm test` in `technical-implementation` after installing the project dependencies. The [earlier container reports](evidence/ci/49389216033/) document the original persistence and hot reload checks.

### Keyboard recovery

In the December 15 browser test, a failed retry moved focus to Properties. Tab returned to Retry Connection. When the search recovered, Tab reached the first home. Retrying the sponsor moved focus to its status, then Tab reached Check Eligibility.

The [recovery tests](client/src/test/AccessibilityReview.test.tsx) check both paths. A Guidepup simulation verified the five tasks in the browser markup. Spoken announcements still need a listener.

## Required reviews

[ChatGPT and Gemini review records](evidence/model-reviews/) include the prompts and responses. The changes kept dialog focus inside the open window, restored focus on close, preserved the Save label and added feedback for failed images and empty results. The button-only suggestion was rejected because a heading link allows direct access to a home.

## Pending

Screen reader observations, peer review of [PR 19](https://github.com/mfalujo23/neighborhood-listing-platform/pull/19) and final sign-off.

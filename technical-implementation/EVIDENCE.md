# Technical Implementation

Michael Falujo

[Earlier source and container checks](https://github.com/mfalujo23/neighborhood-listing-platform/actions/runs/49622950807) · [Jest results](evidence/jest-result.json) · [Container reports](evidence/ci/49389216033/)

## Verified results

| Check | Result |
| --- | --- |
| Source and build | Lint, TypeScript, 11 API tests, 21 Vitest tests, two Jest tests and production builds passed. |
| API and database | PostgreSQL and the API passed health checks. The client received three properties and one sponsor. Records survived database restart and container recreation. |
| Hot reload | Changing the heading updated the open page without reloading it. Restoring the source restored the heading. |
| Keyboard | Enter opened the first home at the dialog heading. Tab and Shift+Tab kept focus inside. Escape returned it to the listing link. Space changed the favorite without opening details. Its new state survived a reload. |
| Filters | A $1,000,000 minimum and Condo produced zero matches. Reset returned three listings and cleared the filter URL. |
| Accessibility | Lighthouse scored 100. Axe found no violations. The [manual contrast check](evidence/contrast-review.json) resolved one incomplete rule at 17.93:1 normally and 14.23:1 on hover. |

The December 15 [Jest tests](client/src/test/PropertyDetails.jest.tsx) use React Testing Library. Run `npm test` in `technical-implementation` after installing the project dependencies. The [earlier container reports](evidence/ci/49389216033/) document the original persistence and hot reload checks.

### Keyboard recovery

In the December 15 browser test, a failed retry moved focus to Properties. Tab returned to Retry Connection. When the search recovered, Tab reached the first home. Retrying the sponsor moved focus to its status, then Tab reached Check Eligibility.

The [tests](client/src/test/AccessibilityReview.test.tsx) cover retry behavior and address formatting.

### Screen reader test

December 15, 2026. Windows Narrator in Chrome, keyboard only, local build with the course sample data.

| Task | What Narrator announced | Result |
| --- | --- | --- |
| Landmarks | Featured Real Estate, heading level 1. Property search filters, search landmark. Sponsored Content, complementary landmark. | Pass |
| Filters | Min Price and Property Type were named combo boxes. Search properties was a button. | Pass |
| Sponsor | Sponsored came before the headline. Check Eligibility named Pacific Coast Mortgage and said the link opens in a new tab. | Pass |
| First home | $1,250,000. Mid-Century Modern Villa, heading level 3. 1428 Elm Avenue, Pasadena, CA 91104. 3 beds, 2 baths, 2,100 sqft. Each fact was read once. | Pass |
| Favorite | Save 1428 Elm Avenue to favorites, toggle button. Space changed off to on. Pressing Space again restored off. | Pass |
| Details | Enter opened the Mid-Century Modern Villa dialog. Tab reached Close property details. After Escape, the next Tab reached Save for the same home. | Pass |
| Search count | A $1,000,000 minimum and Condo gave zero properties. Reset announced three properties. | Pass |

The first test of the shared address format read “space” between parts of the address. The card and dialog now use one text string. Narrator read the full address without the extra words.

## Required reviews

[ChatGPT and Gemini review records](evidence/model-reviews/) include the prompts and responses. The changes kept dialog focus inside the open window, restored focus on close, preserved the Save label and added feedback for failed images and empty results. The button-only suggestion was rejected because a heading link allows direct access to a home.

## Pending

Peer review of [PR 19](https://github.com/mfalujo23/neighborhood-listing-platform/pull/19) and final sign-off.

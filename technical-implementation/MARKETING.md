# Marketing Implementation

Michael Falujo

## Placement demo

Run `npm run build`, then `npm --prefix server run demo:marketing`. Open `http://127.0.0.1:3066/marketing-demo`.

The preview uses the professor's sample records in a temporary local database. It does not use hosted credentials or send messages.

- The header sponsor appears directly below the search filters, with a headline limited to 60 characters.
- Up to three matching properties appear first with a Featured label. Filtering never adds excluded properties back into the results.
- Each property dialog contains one sample financing placement.
- Schedule tour and Message agent open the listing's contact section. The server checks the listing and returns its assigned local sample agent page. Missing or invalid routes are unavailable.
- A live contact record would require a verified listing/agent association and an exact reviewed HTTPS host. No real agent record is enabled.
- The filter response measurement includes the request and the next rendered frame on the current device. It is not a production-speed guarantee.

The ordinary property-search page and original sample records remain available at `/`.

## Monthly report

Run `npm --prefix server run report:marketing -- --input ../tools/marketing/sample-events.json`.

The command prints an aggregate sample report. It includes placement impressions, unique outbound clicks, example charges and effective cost per click. A unique click is one sample visitor per placement in the UTC month, linked to a preceding impression in that month. Duplicate event IDs are counted once; conflicting IDs, invalid dates and unmatched clicks are rejected. Zero-click cost is `n.a.`.

The report contains no visitor IDs or contact details. Charges and events are clearly labeled examples. The command does not schedule or send reports.

## Remaining work

Qualify 50 agents with five active local listings and 50 mortgage/home-service prospects. Real placements need approved partners, contact destinations and assets. Actual outreach, replies, agreements, billing, a subscribed newsletter audience and first-of-month report delivery remain unfinished. No sales, customer traffic or participant results are claimed.

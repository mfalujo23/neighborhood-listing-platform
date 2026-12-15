# Marketing Implementation

Michael Falujo

## Sample placements

Classroom preview for Los Angeles and Pasadena. The examples below use sample listings and offers.

**Search**   |   Any price   |   All property types

| Sponsored · Pacific Coast Mortgage | [Check eligibility](#financing) |
| --- | --- |
| Explore loan options for your next home | Pasadena |

| Featured | Featured | Featured |
| --- | --- | --- |
| [Pasadena](#pasadena) | Los Angeles | Long Beach |
| $1,250,000 | $789,000 | $915,000 |
| 3 beds · 2 baths | 1 bed · 1 bath | 4 beds · 3 baths |

### Pasadena

**1428 Elm Avenue** · Mid-Century Modern Villa · $1,250,000

[Schedule tour](#listing-agent) · [Message agent](#listing-agent)

### Financing

**Sponsored by Pacific Coast Mortgage** · Ask about financing for this property.

### Listing agent

Both buttons lead to the sample Pasadena agent assigned to this home. The demo does not send a message or book a tour.

### Biweekly newsletter

**This week in Pasadena** · See the [three-bedroom villa on Elm Avenue](#pasadena).

**Sponsored** · Planning a purchase? [Explore financing options](#financing).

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

The report shows impressions, unique outbound clicks, sample charges and effective cost per click. Each visitor counts once per placement when both the impression and click occur in the same UTC month. Duplicate events count once. Conflicting IDs, invalid dates and unmatched clicks are rejected. Zero-click cost is `n.a.`.

Append `--dry-run 2027-01-01` to preview December's three separate reports without saving files. Each compares one placement's cost per click with the $2.50–$4.50 course example. Visitor IDs and contact details are excluded.

Append `--outbox` to run the local monthly job. It runs only on the first day of the UTC month and requires the prior month's input. Each sample placement gets one file in `server/marketing-outbox/`. Unknown destinations and conflicting drafts stop the job. Repeating the same job skips existing drafts.

Live delivery is disabled. It requires approved partners, verified destinations and measured results.

# Contextual Sponsor Matching Engine

Michael Falujo

Only approved, active campaigns can appear on an approved property. They must match the placement, include the current date and have a safe HTTPS link. The first five ZIP digits must match or the property must be within the campaign radius. The query returns no owner details or internal notes.

Rank by highest tier, shortest distance, fewest impressions and then sponsor ID. The ID breaks the last tie so changing the input order gives the same result. Show an unpaid house message if no sponsor qualifies.

## Three properties

The [rendered cards](evidence/lab6-disclosure-markup.html) and [selection results](evidence/lab6-actual-results.json) use October 24, 2026 and a five-mile radius.

| Property ZIP | Result | Reason |
| --- | --- | --- |
| 90032 | Exact ZIP sponsor | The ZIP matches even at 25 miles. |
| 90033 | Nearby sponsor | Three miles is inside the radius. |
| 90034 | House message | The ZIP differs and six miles is outside the radius. |

## Verification

Paid cards say “Sponsored” beside the link. Each click checks the current winner and its stored URL. The redirect returned 302 for a valid link, 404 for an ineligible sponsor and 502 for an unsafe stored URL.

Impressions are off by default. When enabled, the event records sponsor ID, placement, time and page type. No IP address or visitor profile is used.

[63 tests passed](evidence/lab6-tests.txt). [Local PostgreSQL tests](backend-evidence/local-sponsor-results.json) verified access, event storage and both supported ID formats. The query plans used four sponsors, too few to justify another index.

## Contribution

I updated the matching rules, tests, disclosure and redirect checks. Rahim Islam built the [team implementation](https://github.com/gavy1997/neighborhood-listing-platform/pull/34). My [review](https://github.com/gavy1997/neighborhood-listing-platform/pull/34#pullrequestreview-6026052085) checked tied results and found that a missing ID or name could pass.

[AI review](lab6-ai-log.md) · [Selection and URL checks](lab6-audit.md)

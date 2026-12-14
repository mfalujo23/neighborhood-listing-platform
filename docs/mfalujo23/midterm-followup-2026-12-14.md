# Midterm verification â€” December 14, 2026

## Source and repair

The open examination branch is `exam/services-booking-eval` in
[PR 11](https://github.com/mfalujo23/neighborhood-listing-platform/pull/11).
[aa09d6d](https://github.com/mfalujo23/neighborhood-listing-platform/commit/aa09d6df603a21c9805f685ffe69edea01e9a34b)
changes only the date and notes error messages in `src/schemas/booking.ts`.
The date format/calendar check and 10â€“2000-character notes limits are unchanged.
No database policy or business rule was changed by this repair.

The corrected local source passed lint, types, 117 unit tests, 19 webhook
tests, 45 backend PostgreSQL checks, 50 midterm PostgreSQL checks and build.
These local database checks use disposable fixtures.

## Real hosted database checks

Before the wording repair, a separate 38-case run used source
`d2b06a7360aeda0979c8d71a8e16a732de63c6f0` at a local Next server with the
authorized Supabase project. Real sign-ins verified the two providers, merchant,
client and administrator. The checks covered the exact five public service
fields, private draft/booking access, invalid and extra fields, denied routes,
administrator booking access, and successful inserts.

One provider-owned draft and one booking were created and verified in the
hosted database. The draft stayed out of public results and the booking response
did not echo contact details. These were classroom records. The run does not
prove a deployed application revision or record applying a new migration.

## Browser checks

At `d2b06a7`, the local browser opened the booking form by keyboard, focused
the first invalid field, and returned focus to the booking button after cancel.
The 320/375/1280-pixel layouts had no horizontal overflow.

At `aa09d6d`, date and notes errors used the corrected plain wording. The
768-pixel layout showed two 340-pixel columns without overflow. The focused
booking button had a visible 3-pixel outline and ring. Earlier keyboard and
successful-booking records remain attached to their original source versions;
they are not relabeled as fresh hosted-browser results.

## Public deployment

The [public services page](https://neighborhood-listing-platform-sable.vercel.app/services)
showed the real approved sample service and corrected date/notes errors.
Vercel separately identified production deployment `D2GSEkWf912V7tdJiT2wJCv6sQYC`
as source `aa09d6df603a21c9805f685ffe69edea01e9a34b`.
[CI run 49378612825](https://github.com/mfalujo23/neighborhood-listing-platform/actions/runs/49378612825)
passed for that source.

A separate 31-case public phase passed real sign-ins and role checks, public
service fields, private-record restrictions, 401/403/400 failures and
administrator booking access. It created no records. These cases overlap the
earlier 38-case phase, so the counts are not combined as unique tests. The
HTTP runner retained its original expected-source label; deployment mapping
comes from the separate Vercel observation, not that label.

## Remaining boundaries

Instructor access and the submission history statement must use their actual
records. Historical generated signing/encryption material prevents an absolute
zero-keys-in-history statement; see the
[classified history findings](security-history-remediation.md).

The [process journal](midterm-ai-log.md) records assistance and verification.
No student-performed testing, partner contribution or instructor credit is
inferred from these automated and browser checks.

## Saved results

The [local application / hosted database report](midterm-dec14-evidence/midterm-local-hosted-results.json), [public report](midterm-dec14-evidence/midterm-public-hosted-results.json), and [deployment record](midterm-dec14-evidence/midterm-dec14-source.json) retain the observed results. No account credentials are included.

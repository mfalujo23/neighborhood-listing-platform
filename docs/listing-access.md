# PostgreSQL, Supabase, CRUD, and Row-Level Security

Michael Falujo

## Demonstration

[Browser result](mfalujo23/evidence/listings-browser-review.json) for [the listings page](../src/app/listings/live/live-listings.tsx) showed one approved home at 20 Example Way for $600,000. The local database test returned the same address and price. Only Garden A qualified for display.

Run these commands from the project folder after `npm ci`. They use an isolated PostgreSQL database and simulated HTTP responses.

```sh
node scripts/verify-listing-access.mjs
npx vitest run src/test/listingsApi.test.ts src/test/liveListings.test.tsx
```

The database rebuilt from scratch. The [inquiry migration](../supabase/migrations/20261215000100_listing_inquiries.sql) created the missing table in a second database and preserved existing messages when run twice. The [sample records](../supabase/local/listing-access-seed.sql) are fictional.

| [Database checks](../scripts/verify-listing-access.mjs) | Result |
|---|---|
| Visitor | Sees approved homes and eligible sponsors. Cannot read messages or change homes. |
| Owner | Can edit an unpublished home and read its inquiries. Cannot approve it. |
| Sponsor owner | Can edit only their own pending campaign. |
| Sender | Can contact an approved listing and read the sent message. |
| Other user | Cannot change another owner’s draft, impersonate the sender or read the message. |
| Server | Can approve a home and read inquiries. |

All 28 access checks passed. A message of 2,000 characters was accepted. Longer messages failed, even with trailing spaces. The [10 route tests](../src/test/listingsApi.test.ts) covered validation, sign-in, saved ownership and safe errors. The [20 page tests](../src/test/liveListings.test.tsx) covered loading, empty results, errors and retry. All passed.

## Relationships

```text
auth.users ──┬── profiles          (id)
             ├── properties        (owner_id)
             ├── sponsors          (owner_id)
             └── inquiries         (sender_id)

properties ──< property_sponsors >── sponsors
properties ──< inquiries
```

Each table has a UUID primary key and a creation time. A property or sponsor can have many links. Deleting either removes its links. Deleting a property or sender removes its inquiries. A message must contain text and fit within 2,000 characters.

## Configuration

[GET](../src/app/api/listings/route.ts) selects public fields from approved homes. POST verifies the session, validates the data and saves an unapproved home with the verified owner. Both use the server settings `SUPABASE_URL` and `SUPABASE_ANON_KEY`. Administrative credentials stay on the server.

Git ignores `.env.local`. A history scan found older generated build keys and public client settings. It identified no Supabase service key.

## Contribution

Michael Falujo · Added the inquiry migration, test data and checks for access, input and listing responses. [Review of Tavia Owens’s listing access changes](https://github.com/towens14/neighborhood-listing-platform/pull/22#pullrequestreview-6026021050).

## Design review

Gemini’s proposed tables used UUIDs, creation times and required links between messages, senders and homes. The existing database already uses an approval flag and authenticated user IDs. Changing those fields to a new status column and profile reference would break the current routes.

The access rules check the signed-in sender and approved property. The tests block other owners, false sender IDs and draft inquiries. Deleting the property or sender also deletes its inquiries. Before deployment, take a backup. To undo access without deleting messages, revoke the client grants on inquiries and restore the previous policies.

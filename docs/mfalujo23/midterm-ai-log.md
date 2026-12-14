# Midterm AI Journal

| Step / Tool | Prompt Summary | Model Output Used | Model Output Rejected & Rationale | Verification Method | Associated Git Commit |
| --- | --- | --- | --- | --- | --- |
| Codex | Implement the exact Version B services/booking interface and required server helper path on the published backend base. | Mounted services page, runtime response validation, shared booking schema, focus/error/receipt behavior, exact Tailwind grid and server-only compatibility module. | Unchecked casts and async event.currentTarget access could crash the interface. A hidden fictional-data fallback would misrepresent hosted availability. | React DOM keyboard and API tests, followed by exact isolated checks in the verification record. | Backend base 5a51dcb; implementation f4ea7ab7adb0a4a50e7506f602bfda92282b2ae5. |
| Codex | Enforce the four required profile roles while preserving legacy rows. | Fresh exact-role bootstrap and forward NOT VALID CHECK plus narrowed profile insert policy. | Widening the allowed new role list solely for old rows would not meet the requirement; silent data conversion was rejected. | Actual local PostgreSQL fresh/legacy fixtures, preserved rows, idempotence, 42501/23514/empty-result cases. | f4ea7ab7adb0a4a50e7506f602bfda92282b2ae5. |
| Codex | Complete administrator approval and removal of unsafe public offerings. | Strict approved/suspended PATCH after verified administrator authorization. | Provider elevation and arbitrary administrator update fields are rejected before privileged execution. | Synthetic transport tests and real local SQL suspension/RLS checks. | f4ea7ab7adb0a4a50e7506f602bfda92282b2ae5. |

No new ChatGPT, Gemini or Google AI Studio midterm experiment was performed in
this implementation pass. Prior team/model records remain historical; the
separate Lab 1 comparison is not relabeled as a midterm experiment. These
implementation checks are not represented as student-performed verification.


## Post-publication model review

The preceding no-new-experiment statement describes the original implementation checkpoint. The following two matching reviews were actually captured after f4ea7ab was published; they did not execute commands or produce the original implementation. The exact shared [prompt](ai-experiments/midterm/prompt.txt) has SHA256 92b8fc2e9bb053643eb5d1ed68977e3600626401fdc558bb157f87b4d322a8ca. [ChatGPT rendered response](ai-experiments/midterm/chatgpt-critique.json) used UI model Instant, with no exact version exposed. [Gemini rendered response](ai-experiments/midterm/gemini-critique.json) records its actual model/settings. Excerpt-relative model line numbers are not treated as repository line locations.

| Step / Tool | Prompt Summary | Model Output Used | Model Output Rejected & Rationale | Verification Method | Associated Git Commit |
| --- | --- | --- | --- | --- | --- |
| ChatGPT / Instant | Exact linked 14850-character source-grounded review prompt. | Anonymous booking abuse controls and request-size limits; explanation of the separate TypeScript, runtime-validation, SQL, RLS, and authentication boundaries. | No provider-verification or future-date business rule was added without requirements. Provider self-registration is a product-policy question, not proven administrator escalation. The required cascading foreign keys remain unchanged. | Compared the captured findings with the exam requirements; local body-limit and booking-capacity tests verify the accepted repairs. Hosted authentication and student testing are not inferred. | Reviewed [f4ea7ab](https://github.com/mfalujo23/neighborhood-listing-platform/commit/f4ea7ab7adb0a4a50e7506f602bfda92282b2ae5); review captures and repairs published in [d6c3b3f](https://github.com/mfalujo23/neighborhood-listing-platform/commit/d6c3b3f93afd5b263d199bdcd70868535cb93103). |
| Gemini / Gemini 4 Hydrogen, High thinking | Identical linked prompt. | Separate profile-query outages from role denial; investigate runtime/SQL email differences; add anonymous-booking capacity controls. | The alleged missing trim check already exists in migration 004. Its exclamation-mark email example did not reproduce; apostrophe/percent differences were verified. Strict public-response failure, required draft/suspended edits, and cascading foreign keys remain intentional. | Actual local PostgreSQL/JavaScript email comparison and API/SQL regression tests. The capacity guard is per-process and does not govern direct PostgREST requests. | Reviewed [f4ea7ab](https://github.com/mfalujo23/neighborhood-listing-platform/commit/f4ea7ab7adb0a4a50e7506f602bfda92282b2ae5); review captures and repairs published in [d6c3b3f](https://github.com/mfalujo23/neighborhood-listing-platform/commit/d6c3b3f93afd5b263d199bdcd70868535cb93103). |

ChatGPT's accepted findings concern booking capacity and request-size limits.
Gemini additionally identifies profile-query error classification and email
contract differences. The 16 KiB body limit and 30-per-60-second capacity guard
are implementation choices verified locally, not exact thresholds supplied by
either model. The retained responses remain unchanged.

These model critiques do not establish student-performed testing or a public deployment. Later executed checks are recorded separately.

## Isolated services and bookings follow-up

The accepted midterm review repairs were applied separately on the exact published exam head f4ea7ab7adb0a4a50e7506f602bfda92282b2ae5. This adds no analytics, media, voice, sponsor or release-feature imports. The five-table exam migrations and existing role rules are preserved unchanged. A bounded JSON reader also protects authenticated administrator PATCH after authorization, using the same request contract.

Verification for the published [d6c3b3f follow-up](https://github.com/mfalujo23/neighborhood-listing-platform/commit/d6c3b3f93afd5b263d199bdcd70868535cb93103) is recorded separately under [exam-followup-evidence](exam-followup-evidence/commands.json) and in the [verification summary](exam-followup-verification.md). The email comparison uses actual anonymous INSERTs into the migrated bookings table and rolls back each example. Production Next HTTP uses disposable fictional PostgreSQL and explicit synthetic local session responses; it does not verify hosted Supabase Auth, cloud migration, account deactivation or real customer activity. Publication of source and evidence does not establish a Canvas submission or student-performed verification.

## December 14 follow-up

| Step / Tool | Prompt Summary | Model Output Used | Model Output Rejected & Rationale | Verification Method | Associated Git Commit |
| --- | --- | --- | --- | --- | --- |
| AI coding assistant | Make booking date and notes errors clear without weakening validation. | Plain date and notes messages; existing format, calendar and length checks retained. | No separate rejected model response is claimed; the existing validation limits were retained. | Lint, types, 117 unit tests, 19 webhook tests, 45 backend and 50 midterm PostgreSQL checks, build, corrected browser errors and 768-pixel focus/layout check. | [aa09d6d](https://github.com/mfalujo23/neighborhood-listing-platform/commit/aa09d6df603a21c9805f685ffe69edea01e9a34b) |

The separate earlier 38-case run used d2b06a7, a local application and real
Supabase Auth/database access. It verified one new owned draft and one private
booking. It is not a public-deployment check. The later public phase passed
31 overlapping read/denial checks without inserts; Vercel independently mapped
that deployment to aa09d6d. See the
[dated verification note](midterm-followup-2026-12-14.md).

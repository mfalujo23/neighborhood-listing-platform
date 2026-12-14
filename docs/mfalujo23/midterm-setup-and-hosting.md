# Midterm setup, hosting, and verification

## Submitted source and branch

The examination source is on `exam/services-booking-eval` in [PR 11](https://github.com/mfalujo23/neighborhood-listing-platform/pull/11), targeting `main`. Keep this PR open for instructor grading. The existing Lab 1 production release is separate evidence and does not certify this examination branch.

## Reproduce the local application

Use the pinned Node 24 / npm 11.21.3 toolchain and lockfile:

```sh
git clone --branch exam/services-booking-eval https://github.com/mfalujo23/neighborhood-listing-platform.git
cd neighborhood-listing-platform
npm ci --ignore-scripts
npm run lint -- --max-warnings 0
npm run typecheck
npm test
npm run build
```

Copy `.env.example` to the ignored `.env.local` file and configure the selected Supabase project. The URL and public-client key configure ordinary requests; privileged administrative routes additionally require a server-only service key. These variables are deliberately not named `NEXT_PUBLIC_*`. Never put actual values in Git, an AI prompt, or the submission PDF.

Run `npm run dev` and open `http://localhost:3000/services`. The app must display real approved services from the configured backend; a configured URL alone does not establish database access or a working booking flow. Fictional fixture transports in the retained tests are explicitly local scaffolding.

## Hosted database verification sequence

1. Confirm the intended project and inspect its existing migration history and schema before changing it. Do not assume that the shared project's name in `supabase/config.toml` establishes ownership or authorization.
2. Run [the read-only schema preflight](../../supabase/audits/midterm-preflight.sql). It reports table/column constraints, RLS policies and grants without reading customer or Auth records. This is inspection, not an authorization test or migration-success claim.
3. Review the required [exam migration](../../supabase/migrations/20261029140000_exam_services_persistence.sql), [forward compatibility repair](../../supabase/migrations/20261118000400_restore_backend_contracts_rls.sql), and [role-contract repair](../../supabase/migrations/20261118000700_midterm_profile_roles.sql) against the actual project. Apply only the missing, reviewed migrations using the authorized project connection. Do not replay all legacy migration files blindly or run the local Auth-bootstrap fixtures against a hosted project.
4. Use disposable, clearly identified test identities to verify anonymous reads, provider A and B ownership isolation, client booking privacy and administrator access. Authenticate through real Supabase Auth and exercise the actual PostgREST/Next.js routes. Save redacted results and clean up only the records created for that audit.
5. Verify the deployed `/api/services` returns only `id`, `title`, `hourly_rate`, `duration_minutes` and `coverage_radius_miles` for approved, active services. Verify invalid/extra-key POST bodies return structured 400 errors; valid authenticated providers create owned drafts with 201; booking contact details remain private.
6. Record the exact deployed source revision and public `/services` URL. A Vercel Ready status or a sign-in page with HTTP 200 does not establish a public working application. Check the booking UI, assets, keyboard focus and error/retry behavior without accessing real customer information.

## Evidence and current limits

- [December 14 verification](midterm-followup-2026-12-14.md) records the booking-message repair, fresh local checks and the separate 38-case local-application/hosted-database run.

- [Requirements and traceability](../requirements.md) contains three sized Given/When/Then stories.
- [Security audit](../security-audit.md) and [follow-up verification](exam-followup-verification.md) retain the actual local results and their limits.
- [AI journal](midterm-ai-log.md) and [team journal](../ai-log.md) distinguish implementation from retained postimplementation critiques and link published commits.
- [History classification](security-history-remediation.md) documents inherited findings. Current-source ignore rules do not erase committed historical build keys; a zero-keys-throughout-history statement is not currently supported.
- Instructor `pdt605` was invited again on December 14 and is pending acceptance. This is an invitation record, not accepted membership or proof of access before the original deadline.
- Real hosted Auth/PostgREST behavior is recorded in the 38-case local-application phase and overlapping 31-case public phase. Vercel separately maps the working public services page to aa09d6d. These checks do not record executing a new migration; retain the actual schema/migration receipts.

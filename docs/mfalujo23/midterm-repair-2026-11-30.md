# Midterm repair review - November 30, 2026

This dated record is retained. See the [December 14 follow-up](midterm-followup-2026-12-14.md) for later hosted-database and browser checks.

This follow-up reviews the existing examination work without claiming that new cloud actions or student-performed checks occurred.

## Confirmed implementation

The required five-table schema, RLS isolation, strict service contract, exact five-column public service response, authenticated provider draft creation, server-only helper and semantic responsive booking UI are already implemented. The source review did not justify inventing new district taxonomies, provider-vetting rules or Auth-account deactivation requirements beyond the supplied schema and rubric.

Existing `timestamptz DEFAULT now()` columns represent the correct instant. The rubric uses a different UTC-default expression; no time bug was established, so these defaults were not changed merely to alter their spelling.

## Repairs prepared in this follow-up

- Corrected the retained ChatGPT/Gemini finding attribution and replaced stale publication placeholders with the actual `f4ea7ab` and `d6c3b3f` commit references.
- Added a credential-free environment template and a [midterm-specific setup/hosting guide](midterm-setup-and-hosting.md).
- Added a [read-only hosted schema preflight](../../supabase/audits/midterm-preflight.sql), keeping inspection separate from real Auth/RLS/API proof.
- Fresh strict lint, TypeScript, 117 unit tests, 19 webhook tests, 45 backend PostgreSQL checks, 50 midterm PostgreSQL checks, and the production build passed. Dependencies were copied from an installation with the exact matching lockfile; this was not a new local clean install.
- The new read-only preflight executed successfully in disposable PostgreSQL/PGlite and reported all five examination tables with RLS enabled. No hosted database was inspected or changed.
- The current-source/client-bundle scan found only three explicitly synthetic test strings, no server credential names in client assets, and no exact matches for the historical generated signing/encryption values compared in memory. This is bounded current-source evidence, not a clean-history certification.
- Reconciled current main while retaining the examination implementation and both the Lab 1 and midterm AI-log sections. Runtime/config/migration comparison verified no behavior changes beyond line endings. The examination PR remains open for grading.
- [Redacted verification results](midterm-repair-evidence/verification.json) preserve the actual scopes and outcomes. Historical results retain their original dates.

## Remaining external evidence

The authorized Supabase project and Vercel deployment must be connected and selected before applying/auditing cloud changes. Instructor collaborator membership is not proven by public read permission. Historical scanner findings prevent an absolute clean-history statement. A local clean-history alternative can be reviewed without rewriting the original team repository, but publication requires a chosen, instructor-acceptable destination.

These checks are not represented as student-performed verification. No instructor credit, email, collaborator acceptance, cloud migration or Canvas submission is inferred from this November 30 record.

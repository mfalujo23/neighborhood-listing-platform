# Production Release-Gate Verification & Pipeline Audit

## Commands

```sh
npm ci --ignore-scripts
npm run lint -- --max-warnings 0
npm run typecheck
npm test
npm run build
npm run test:release
```

The `Release verification` workflow runs these commands in order. A failed command stops later steps. Browser checks use a new Chrome profile, a production Next server, and a disposable local PostgreSQL database. External browser requests are blocked. They do not contact the hosted database.

| Gate | Pass condition | Blocking failure |
| --- | --- | --- |
| Build | Types and production build exit 0. | Compiler error or failed build. |
| Tests | All unit, component and webhook assertions pass. | A failed assertion returns nonzero. |
| Migrations | Fresh and existing-schema checks preserve records and allow the forward migration to repeat. | SQL error or preservation assertion failure. |
| RLS | Authorized access works; unauthorized reads/writes are denied. | Unexpected readable row or successful forbidden write. |
| Accessibility | Real Lighthouse accessibility score is at least 90; axe reports zero critical violations. Other findings remain in the reports. | `A11Y_GATE_FAILED`, invalid report or scanner failure. |
| Core flow | Both listing filters work; keyboard booking validates input, saves exactly one matching database record and focuses its receipt; 390px layout does not overflow. | Browser assertion, page error or `BOOKING_PERSISTENCE_FAILED`. |
| Smoke | Health matches the exact expected source digest and commit; both public data endpoints return valid approved records. | `SMOKE_FAILED`, wrong version, wrong contract or request failure. |
| Rollback | Still requires a hosting adapter and an observed automatic restore of the previous verified deployment. | No hosted rollback is performed by these commands. |

`npm run test:release` also proves three controlled failures: a missing form label, a false booking receipt without persistence, and a wrong source digest. Each child check must exit 1 with its expected error. The normal checks must exit 0. The deliberate failures affect only the disposable fixture or a separate browser page; application source is unchanged.

Reports, original screenshots and command logs are saved in `artifacts/release-gates/`. The manifest records source hashes and separate workflow hashes. The generated source digest is bundled into `/api/health`; changing source after a build cannot make an older built health response match the new digest.

Hosted read-only check:

```sh
node scripts/release/smoke.mjs --base HTTPS_ORIGIN --commit FULL_COMMIT_SHA --source-digest SHA256_FROM_BUILD_MANIFEST --out smoke.json
```

Hosted URLs require HTTPS and a full commit SHA. `local` is accepted only for loopback. A successful local smoke test is not proof of a deployed release. Automatic hosting promotion and rollback must be connected separately; a GitHub check alone does not control a separate automatic deployment.

Automated browser checks do not replace human usability sessions or screen-reader review.

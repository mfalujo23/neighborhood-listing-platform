# Automatic release recovery

The `Production release` workflow runs only on `fix/release-verification` and stays disabled until `CIS3610_RELEASE_ENABLED` is `true`. The existing `Release verification` workflow runs lint, types, tests, a production build, browser checks, accessibility checks and failure demonstrations first. The release job checks that its downloaded evidence matches the exact source and workflow files.

The release job reads Vercel's project, deployment and production-alias records. It requires the expected project/team, configured production branch, a persistent `exit 0` Ignored Build Step, no repository override, and no pending automatic production release. A serialized GitHub job covers staging, promotion and recovery. Other authorized operators must not start manual production changes during the release; unexpected deployment changes stop the job.

The candidate is built with `--prod --skip-domain` and a temporary, deployment-only `ignoreCommand: "exit 1"`. This keeps production on the previous deployment. The job checks the persistent project setting again, then checks the candidate's unique URL before promotion. Its GitHub OIDC token is sent only to that API-verified origin in the `x-vercel-trusted-oidc-idp-token` header. Redirects are refused. No persistent bypass secret is created.

After promotion, the same source-bound checks run on the public production origin. A failure triggers one rollback to the immediately previous verified deployment. The job checks the alias and repeats the previous deployment's smoke tests. Recovery does not make the failed candidate pass: its job exits 1. No database rollback occurs. A CLI timeout does not cancel a remote operation; the job checks status and observed identity before deciding the outcome.

The deployment install command is `npm ci --ignore-scripts` so installation preserves the verified lockfile. The temporary CLI configuration is outside the source tree; the hosted smoke check must still match the exact CI source digest before promotion.

The source digest includes every value in `vercel.json` using recursively key-sorted JSON. Whitespace and object-key order do not change this configuration hash; changed values or array order do. Invalid JSON and non-object root configurations stop verification. All other source files keep exact-byte hashes.

## Modes

| Mode | Result |
| --- | --- |
| `stage-only` | Build and verify the candidate without promoting it. Used to prepare the first baseline with the source-bound health route. |
| `release` | Verify the baseline, stage and check the candidate, then promote and check production. Roll back if needed. |
| `rollback-drill` | Set a deployment-only health failure for the exact production origin. The unique staged URL stays healthy; after promotion `/api/health` returns 503. Restore and verify the prior deployment. An ineffective drill also restores the prior deployment and fails. |

Ordinary deployments explicitly clear the drill setting. The failure setting exists only in the rejected drill deployment; it is not saved in project environment settings or applied to the recovered baseline.

## Configuration

- CLI OIDC policy: GitHub account `mfalujo23`, repository `mfalujo23/neighborhood-listing-platform`, workflow name `Production release`, branch `refs/heads/fix/release-verification`, audience `https://github.com/mfalujo23`, this Vercel project only. The inspected effective scopes are `read-write:deployment`, `read:deployment-check`, `read:project` and `read:team`; selected command names are not the full permission boundary. No environment-export scope is requested.
- Trusted Sources: the same account, repository, workflow, branch and audience; destination Vercel environment **Production** only. It allows this workload's short-lived identity to read the protected staged production URL. Existing protection stays enabled.
- Project Ignored Build Step: `exit 0`. The current expected production branch is `setup/mfalujo23-lab1-remediation`; the job reads and compares the provider value rather than assuming it is `main`. Existing builds or pending promotions must finish or be canceled before the first run.
- GitHub environment: `coursework-production`. Set non-secret variables `VERCEL_TEAM_ID`, `VERCEL_PROJECT_ID`, `VERCEL_SCOPE`, `VERCEL_CLI_POLICY_ID`, `CIS3610_PRODUCTION_BRANCH`, `CIS3610_RELEASE_ENABLED`, `CIS3610_RELEASE_MODE`, `CIS3610_PREVIOUS_DEPLOYMENT`, `CIS3610_PREVIOUS_COMMIT` and `CIS3610_PREVIOUS_DIGEST`. The enable variable must be available at repository scope because it controls the verification job. The CLI action supplies its short-lived credential; the source contains no tokens.

Bootstrap uses `stage-only`, with the observed current production ID and commit. Review its passing unique-URL smoke report, then promote that exact staged deployment and verify the public source-bound health/listings/services checks. Record its ID, full commit and digest as the previous-release variables. Only then run `rollback-drill`. After the drill, return the mode to `release` or disable the workflow. Each run is triggered by a push to the focused branch.

Local tests exercise provider responses and failures with injected data. They do not establish a hosted rollback. The live gate is complete only when the real workflow produces the failed-candidate, recovered-baseline and source-bound smoke records.

References: [Vercel rollback](https://vercel.com/docs/cli/rollback), [staged deployments](https://vercel.com/docs/cli/deploy), [per-deployment ignore command](https://vercel.com/docs/project-configuration/vercel-json#ignorecommand), [CLI OIDC](https://vercel.com/docs/cli/oidc), [Trusted Sources](https://vercel.com/docs/deployment-protection/methods-to-bypass-deployment-protection/trusted-sources).

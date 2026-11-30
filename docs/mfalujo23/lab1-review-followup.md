# Lab 1 review follow-up and evidence index

Observed through Codex on November 30, 2026. This record distinguishes automated checks from student-performed work.

## Response to the partner review

[Gabriela's November 26 review feedback](https://github.com/mfalujo23/neighborhood-listing-platform/pull/4#issuecomment-7186245283) requested review of PR scope, committed logs, and workflow names.

- **Scope:** The source changes provide the Lab 1 purpose and three feature cards; Tailwind, ESLint, and pinned dependencies make the requested stack and commands reproducible. Deferred server-only Supabase initialization and its caller changes permit a credential-free app-shell build. The fictional webhook fixture and tiny lint repairs make the inherited test and lint commands usable. No new later-lab feature is introduced. Existing source line endings were normalized to LF so small changes have reviewable diffs. The lockfile is retained because it records the dependency tree.
- **Evidence:** The rubric asks for verification evidence; it does not specifically require raw logs. Existing logs and provider responses are intentionally retained as supporting evidence, alongside the concise index below. They are versioned course records, rather than generated build folders. Their historical dates and scopes remain unchanged.
- **Required checks:** GitHub's main-branch endpoint reported `protected: false`, protection disabled, and no required check contexts; the repository rulesets endpoint returned an empty list. No active rule refers to the old workflow/job name. The current workflow is `Project checks`, job `verify`, displayed as `Lint, types, tests, and build`; it runs strict lint, TypeScript, tests, and build without tolerated failures.
- **Current main:** Commit `aac017d` changes only the workflow; its workflow blob is identical to the reviewed PR version. The follow-up commit includes current main as a parent, preserving the credential-cleanup ancestry.

## Evidence index

| Requirement | Evidence |
| --- | --- |
| App shell, stack, and purposeful commits | [PR 4](https://github.com/mfalujo23/neighborhood-listing-platform/pull/4), [commits](https://github.com/mfalujo23/neighborhood-listing-platform/pull/4/commits), `src/app/page.tsx`, `package.json`, Tailwind PostCSS and ESLint configs |
| Environment, local page, responsive checks, and original command output | [Verification notes](lab1-verification.md), [retained logs](lab1-evidence/) |
| Strict GitHub checks | [Workflow and runs](https://github.com/mfalujo23/neighborhood-listing-platform/actions/workflows/deploy.yml), [previous verified PR-head job](https://github.com/mfalujo23/neighborhood-listing-platform/actions/runs/44430064760/job/135244861704), [CI evidence](ci-verification.md) |
| ChatGPT/Gemini comparison and six required fields | [Personal AI log](lab1-ai-log.md), [team AI log](../ai-log.md), [matching prompt and actual provider captures](ai-experiments/README.md) |
| Hosting history | [Deployment verification](lab1-deployment-verification.md), README hosting links |
| Partner contribution | [Gabriela's November 26 review feedback](https://github.com/mfalujo23/neighborhood-listing-platform/pull/4#issuecomment-7186245283) |

## November 30 verification

A fresh isolated copy of all 122 tracked files at PR head `d6cb963` passed the following local checks through Codex. Node was `v24.22.3`, npm `11.21.3`, and Git `2.56.0.windows.2`. Cached installed dependencies were copied from the previously verified matching lockfile; this local run is not described as a new clean install.

| Command | Actual local result |
| --- | --- |
| `npm run lint -- --max-warnings 0` | Exit 0 |
| `npm run typecheck` | Exit 0 |
| `npm test` | Exit 0: 33 Vitest tests and 5 webhook tests |
| `npm run build` | Exit 0; homepage and eight API routes built without external credentials |

The final normalized overlay also passed all four local commands. Each of the ten existing source files was verified byte-for-byte equal to the earlier source after CRLF-to-LF conversion. Existing missing-Upstash warnings concern the unconfigured later telephony integration; those services are not certified by these checks.

A host-local production server at `http://127.0.0.1:3018/` returned HTTP 200 without cookies. It rendered the BarrioList purpose, one project h1, the feature-section h2, and exactly three article cards with h3 headings Listings, Neighborhood sponsors, and Voice help. All six referenced CSS/JavaScript assets returned 200. An unauthenticated `/api/admin/bookings` request returned 401. This is terminal-driven HTTP/HTML verification, not a browser-console or student private-window check.

The [GitHub run for cleanup commit 66515f1](https://github.com/mfalujo23/neighborhood-listing-platform/actions/runs/46506365206) passed its fresh locked install, strict lint, TypeScript, tests, and production build. Vercel reported the corresponding preview Ready, but an anonymous request redirected to Vercel login. The final documentation revision must also pass checks before merge; publication and final public-URL checks are recorded in [PR 4](https://github.com/mfalujo23/neighborhood-listing-platform/pull/4).

The required branch `setup/app-shell` was created from the reviewed Lab 1 revision. PR 4 retains its original `setup/mfalujo23-lab1-remediation` head to preserve its commits and partner discussion. This records the present branch setup without claiming the original workflow used a different historical name.

Anonymous HTTPS probes through Codex returned 200 for the production alias. Its current headings were BarrioList, Explore your neighborhood, Listings, Neighborhood sponsors, and Text assistance. That observation does not establish the required Voice help card. The historical immutable deployment redirected to Vercel sign-in, so its HTTP 200 was a login page and is not public app evidence. This initial observation is retained to explain the URL correction; final production checks are recorded in PR 4.

## Remaining student actions

- Review the implementation and explain it in your own words; personally check the page and console.
- Open the final public deployment in a private browser window. Codex HTTPS requests are anonymous network checks, not a claim that the student used a private browser.
- In Google AI Studio, save the retained prompt with the title **App Shell Architect**. The repository preserves its exact text and the temporary Gemini response; saving a prompt inside AI Studio is not available through this Codex GitHub/local workflow.
- Submit the repository, PR, deployment, individual contribution, and evidence links in Canvas. No Canvas submission or instructor credit is claimed.

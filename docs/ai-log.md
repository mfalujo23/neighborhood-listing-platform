# AI Collaboration Log

## Assignment Checkpoint Prompt

> "Review this React component for semantic HTML, WCAG-oriented keyboard access, responsive behavior, and TypeScript safety. Return: issue, why it matters, smallest change, and a manual test. Do not claim compliance from code alone."

---

## Tool 1: ChatGPT

### Output Summary

- **Issue:** Missing explicit `type="button"` on interactive action buttons in property cards.
- **Why it matters:** Without an explicit type, buttons inside forms can accidentally trigger form submissions on Enter key press.
- **Smallest change:** Add `type="button"` to card buttons.

### Evaluation

- **Accepted suggestions:** Added explicit `type="button"` attributes across interactive components.
- **Rejected suggestions:** Recommending inline `onClick` handlers for static links; preferred native `<a>` anchors for semantic accessibility.
- **Manual test result:** Tabbed through cards with keyboard; verified buttons do not trigger unexpected form submits.

---

## Tool 2: Gemini

### Output Summary

- **Issue:** Lack of visible focus indicators (`focus-visible:ring-2`) on key interactive links and custom filter selects.
- **Why it matters:** Keyboard users relying on Tab navigation cannot identify which element currently has focus.
- **Smallest change:** Applied Tailwind focus ring utility classes (`focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500`).

### Evaluation

- **Accepted suggestions:** Updated `SearchFilters` select controls and `PropertyCard` interactive links with `focus-visible:ring-2`.
- **Rejected suggestions:** Suggestions to replace standard HTML form labels with `aria-label` attributes; retained `<label>` elements for screen reader compatibility.
- **Manual test result:** Tested with `Tab` and `Shift+Tab`; verified distinct outline rings on active elements.

---

## Checkpoint: JSON Schema and Data Contract Architecture

### Prompt Pattern Used

> "Given these fictional listing requirements, propose a strict JSON Schema. Identify ambiguous business rules before writing the schema. Then provide valid and intentionally invalid examples and explain what a validator should reject."

### Models Consulted

- **Gemini (3.5 Flash / AI Studio):** Primary generator for schema structure, Zod definitions, and structured JSON output.
- **ChatGPT:** Secondary critique for identifying edge-case normalization issues and business rule ambiguities.

### Useful Output Accepted

- Strict JSON Schema requiring core property fields and enforcing `additionalProperties: false`.
- Single source of truth Zod schema in TypeScript (`src/schemas/property.ts`).
- AJV validation script with programmatic error logging (`scripts/validate.js`).

### Rejected Output and Corrections

- **Rejected:** Initial output returned `price` as a formatted string (for example, `"$450,000"`).
  - **Correction:** Enforced a strict numeric constraint (`"type": "number"`, `"minimum": 0`) in the prompt system instructions and schema definition.
- **Rejected:** Permitted loose free-text strings for `amenities` (for example, `"Central AC"` versus `"air-conditioning"`).
  - **Correction:** Adopted controlled enum values in the Zod contract and documented the decision in `docs/adr/001-data-contract.md`.

### Verification Summary

- **Seed records:** 100% of generated records passed local AJV validation (`node scripts/validate.js`).
- **Invalid fixtures:** Unit tests verified failure cases for missing ID, negative price, invalid ZIP format, and unexpected additional fields.
- **Privacy verification:** Confirmed zero personal, secret, or real client data present in prompts or committed files.

---

## Boundary Validation Implementation

- Implemented Zod schema parsing in `src/lib/api.ts`.
- Structured directory hierarchy (`src/lib/` and `src/test/`) and verified native TypeScript execution via `tsx`.
- Verified JSON schema validation using `node scripts/validate.js`.

---

## Midterm Practical Exam — Initial Requirements Draft

- **Tool:** ChatGPT
- **Prompt:** "Please explain these two assignments, and let's do them for this class for Rahim Islam step by step." The exam instructions were provided as context.
- **Output used:** The three user stories, acceptance criteria, estimates, traceability paths, and open questions in `docs/requirements.md`.
- **Output rejected / rationale:** No implementation or security claims were accepted without checking the migration, routes, and test results. The district/coverage-zone and booking-policy details remained open questions because the instructions did not fully define them.
- **Verification:** Compared the stories with the three stakeholder roles and requirements in the exam instructions; recorded unresolved schema questions in `docs/requirements.md`.
- **Associated commit:** Pending.
- **Other AI tools:** Gemini and Google AI Studio have not been used for this draft.

# AI Provenance Journal

| Step / Tool | Prompt Summary | Model Output Used | Model Output Rejected & Rationale | Verification Method | Associated Git Commit |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Part 3: DDL Architecture** | Generated PostgreSQL DDL with strict checks, foreign keys, and RLS policies. | DDL structure for `profiles`, `services`, `bookings`, `service_categories`, and junction tables. | Rejected initial attempt that omitted `status IN ('draft', 'pending', 'approved', 'suspended')` check constraint. | Executed migration via Supabase CLI; verified table creation in remote dashboard. | `feat(db): add versioned persistence schema for local services` |
| **Part 4: RLS Policies** | Generated least-privilege RLS policies for anonymous, provider, client, and admin roles. | Provider-scoped `UPDATE`/`DELETE` policy restricting modifications to `draft` or `suspended` listings. | Rejected policy allowing providers to delete live `approved` listings without admin oversight. | Executed SQL audit matrix tests in Supabase SQL Editor as different roles. | `security(rls): enforce role-based access control policies` |
| **Part 5: Data Contract** | Generated Zod validation schema for service POST requests with strict property checks. | Zod object schema with `.strict()` modifier and min/max length constraints. | Rejected default `.passthrough()` validation as it allows unexpected body attributes. | Ran unit tests against API handler using invalid payloads (missing titles, extra keys). | `feat(api): implement runtime validation contract and service handlers` |
| **Part 6: UI Component** | Generated responsive Tailwind React component for `ServiceCard.tsx`. | Semantic `<article>`, `<header>`, `<ul>` structure and Tailwind `grid-cols-1 md:grid-cols-2 lg:grid-cols-3`. | Rejected generic `<div>` layout and buttons missing explicit `aria-label` attributes. | Tested WCAG keyboard navigation (`Tab`/`Enter`) and inspected DOM structure. | `feat(ui): add accessible semantic ServiceCard component` |

## Week 6 Lab 6 — Adversarial Sponsor Matching Review

### Prompt

> Act as an adversarial tester for the contextual sponsor-selection function. Find edge cases involving dates, ZIP codes, distance, ties, approval status, empty data, and unsafe URLs. Do not suggest user profiling or sensitive housing targeting.

### Tools Consulted

- **Gemini:** Reviewed sponsor-selection and destination-URL edge cases.
- **ChatGPT:** Critiqued the matching rules and Gemini's findings.

### Useful Findings and Decisions

- Added checks for inclusive campaign date boundaries, malformed or inverted date ranges, exact ZIP matches, radius boundaries, inactive or pending sponsors, empty candidate lists, and deterministic tie-breaking.
- Kept tier ahead of distance in ranking as an intentional policy: eligible higher-tier sponsors rank first; distance, impression count, and sponsor ID break later ties.
- Require valid distance, radius, and impression values so missing or invalid data cannot affect ranking unpredictably.
- Use a stable sponsor-ID comparison for the final tie-break.
- Hardened destination URL validation to require public HTTPS URLs and reject credentials, IP addresses, local or reserved hostnames, and nonstandard ports. The redirect route also validates the stored destination before redirecting.
- Treat campaign dates as inclusive calendar dates. ZIP targeting uses exact ZIP matching; radius matching is evaluated separately.

### Rejected or Qualified Findings

- Treated “a higher-tier sponsor may be farther away than a lower-tier sponsor” as a policy choice to document, rather than an implementation defect.
- Did not add DNS lookups or fetch sponsor destinations during validation. The app redirects the visitor and does not request the destination from the server.

### Verification

- Added sponsor-matching and URL-validation tests.
- `npm test`: 33 tests passed across 3 test files.
- `npm run build`: completed successfully.
- Tested the redirect route with an invalid sponsor ID and an unsafe stored URL; it returned errors instead of redirecting. A valid approved sponsor destination returned HTTP 302.

### Associated Commit

`f5bf704` — Complete Week 6 sponsor matching engine.

---

## 2026-11-18 - mfalujo23 Lab 1 remediation and matching model critique

This appended entry records new work prepared with Codex for `mfalujo23`.
Earlier entries above remain historical team records and are not attributed to
this account or re-certified by this entry. The user reports an instructor
solo-work exception; no partner activity or peer review is invented.

See the [personal Lab 1 AI journal](mfalujo23/lab1-ai-log.md) for the exact
matching prompt, two observed ChatGPT/Gemini differences, useful and rejected
output, verification, and implementation commit links. The
[provider captures](mfalujo23/ai-experiments/README.md) preserve the actual output.

| Tool | Prompt | Output used | Output rejected or qualified | Verification | Commit |
| --- | --- | --- | --- | --- | --- |
| Codex | Repair the inherited shell, setup, authorization initialization, and checks. | Purpose, three accessible cards, pinned tooling, lazy privileged client, strict CI. | Earlier team evidence was not credited to this account; fake credentials and tolerated failures were rejected. | Actual local responsive/Fast Refresh checks and successful hosted lint/types/33 Vitest + 5 webhook tests/build. | `fae1a1e`, `0790888`, `4fd8974`, `716883f`; full links in the personal journal. |
| ChatGPT website, Instant; exact version not exposed | App Shell Architect; same complete prompt as Gemini. | Plain-language stack explanation, src layout, inherited-history safety, and planned-voice honesty used to critique existing work. | Tablet-three-column example; no command-result or student-check claims accepted. | Captured completed rendered response compared with source/course requirements and actual 375/768/1280 evidence. | Critique of source `fae1a1e`; prompt, captures, and comparison published in [d6cb963](https://github.com/mfalujo23/neighborhood-listing-platform/commit/d6cb963558c375d66b3eac218d4f76ea812c40a0). |
| Gemini 4 Hydrogen, AI Studio, High thinking | Same App Shell Architect prompt; temporary chat. | Fresh/inherited workflow distinction, tool explanations, and proposed 1/2/3-column verification. | No-src-dir flag conflicts with the course; nested section/card headings require h3 cards; sample missing routes were not copied. | Actual Markdown capture compared with source/specification; no suggested generator commands executed. | Critique of source `fae1a1e`; prompt, captures, and comparison published in [d6cb963](https://github.com/mfalujo23/neighborhood-listing-platform/commit/d6cb963558c375d66b3eac218d4f76ea812c40a0). |

The model experiments followed implementation and are documented as critique.
The prompt and captures were published in commit `d6cb963`. AI Studio used a
temporary chat; a saved reusable AI Studio prompt is not claimed. [Gabriela's November 26 review feedback](https://github.com/mfalujo23/neighborhood-listing-platform/pull/4#issuecomment-7186245283)
is recorded in PR 4 and is an attributable discussion contribution, rather than
a formal approval. The [November 30 follow-up](mfalujo23/lab1-review-followup.md)
records the responses to that feedback and current verification. Student
explanation and personal checks, and saving the titled prompt in AI Studio,
remain outstanding.

## Lab 3: observed provider reviews and returned-data validation

| Step / Tool | Prompt Summary | Model Output Used | Model Output Rejected & Rationale | Verification Method | Associated Git Commit |
| :--- | :--- | :--- | :--- | :--- | :--- |
| AI Studio / Gemini 4 Hydrogen, High | Generate five records from supplied fictional notes under the configured schema; exact prompt/settings: [attempt 1](mfalujo23/ai-experiments/lab3/attempt1-settings.json) | Recorded the actual structured-output setting and first response as evidence | Outer object containing encoded JSON was rejected; it was not silently repaired into accepted data | Canonical collection validator returned invalid_type at the root, expected array | 50030fbf26d6d80c5c59b3ce12d7c9678e5a505e |
| AI Studio / Gemini 4 Hydrogen, High | Correct only the output shape; [exact second prompt](mfalujo23/ai-experiments/lab3/attempt2-prompt.txt) | Exact second-response JSON array is the active five-record fixture | This capture records structured output as off; no successful structured-mode claim is made for attempt 2 | All five records pass unchanged; active page validates before rendering; original local fixture bytes preserved | 50030fbf26d6d80c5c59b3ce12d7c9678e5a505e |
| AI Studio / Gemini 4 Hydrogen, High | Review ambiguity, normalization, amenities and five examples; [exact prompt](mfalujo23/ai-experiments/lab3/normalization-prompt.txt), [full output](mfalujo23/ai-experiments/lab3/gemini-normalization.json) | Normalized Property/Sponsor/junction storage, embedded read projection, controlled amenities; returned valid and negative examples | No unconfirmed v4-only UUID or business-semantic change; exported minLength warning does not replace existing runtime trim | Executed five returned examples: one accepted; four rejected only for missing ID, negative price, malformed ZIP or hoa_fee | 50030fbf26d6d80c5c59b3ce12d7c9678e5a505e |
| ChatGPT website / Instant; version not exposed | Same [review prompt](mfalujo23/ai-experiments/lab3/normalization-prompt.txt); [full output](mfalujo23/ai-experiments/lab3/chatgpt-normalization.json) | Normalization and controlled-enum recommendations; all five complete returned records | Three earlier partial/schema illustrations excluded from the complete-record tests; intentionally invalid records remain negative cases | Executed five complete examples: one accepted; four rejected for intended faults, including virtual_tour_url | 50030fbf26d6d80c5c59b3ce12d7c9678e5a505e |
| Local Node/Zod validation / Codex | Validate actual returned examples and both raw seed attempts against the canonical source without changing constraints | Assertion-based validator, captured exact issues, twelve provider-data regression cases, portable source/prompt capture | Model predictions alone are not treated as executed results; original local fixtures are not relabeled as Gemini output | scripts/verify-lab3-provider-data.ts; providerPropertyData.test.ts; exact output in extracted/canonical-zod-validation-terminal.txt | 50030fbf26d6d80c5c59b3ce12d7c9678e5a505e |

The published integration uses the exact returned second-attempt JSON bytes.
ADR 001 records the controlled-amenity decision, storage/projection distinction,
accepted/rejected recommendations and unresolved business questions.

### Listing checks · December 15 · Michael Falujo

AI-assisted checks used the original [two prompts and responses](mfalujo23/ai-experiments/lab3/). The validator rejected the encoded response and accepted the five records returned as an array. Both sets of examples rejected a missing ID, a negative price, an invalid ZIP and an extra field. The five cards appeared on the [listings page](https://neighborhood-listing-platform-sable.vercel.app/listings). Lint, types, 55 unit tests, 5 webhook tests and the production build passed. [Reviewed code](https://github.com/mfalujo23/neighborhood-listing-platform/commit/b81a1cda6e1f0cc925576916ace3d2c0c8af1264).

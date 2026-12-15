# Contextual Sponsor Matching Engine

Michael Falujo

## AI review

The [shared prompt](https://github.com/mfalujo23/neighborhood-listing-platform/blob/f2b4c2fd5a1c085539a838ea969ab1586c663804/docs/mfalujo23/ai-experiments/consolidated/prompt.txt) asked both tools to review eligibility, ranking and disclosure, identify a specific issue and suggest a test.

- [ChatGPT](https://github.com/mfalujo23/neighborhood-listing-platform/blob/f2b4c2fd5a1c085539a838ea969ab1586c663804/docs/mfalujo23/ai-experiments/consolidated/chatgpt-review.raw.json) flagged ZIP+4 handling. The query and matcher both compare the first five digits. I kept that rule and checked dates, radius boundaries and ties.
- [Gemini](https://github.com/mfalujo23/neighborhood-listing-platform/blob/f2b4c2fd5a1c085539a838ea969ab1586c663804/docs/mfalujo23/ai-experiments/consolidated/gemini-review.raw.json) found that a numeric ID could pass validation and a numeric ZIP could crash selection. The [fix](https://github.com/mfalujo23/neighborhood-listing-platform/commit/404a763b78dbcaff509a5172dea83c302e40ca76) rejects invalid types before comparison.

I skipped the suggested ZIP rewrite because both checks already agree. Five new cases check invalid IDs and ZIPs. [All 63 tests passed](evidence/lab6-tests.txt).

import assert from 'node:assert/strict';
import { mkdtemp, readdir, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { createMarketingReport } from '../../shared/marketing-report.js';
import { monthlyDrafts, queueMonthlyReports } from '../src/marketing-monthly.js';

const sample = JSON.parse(await readFile(new URL('../../tools/marketing/sample-events.json', import.meta.url), 'utf8'));
const report = createMarketingReport(sample);
const first = new Date('2027-01-01T00:00:00Z');

test('only the first UTC day selects the previous calendar month', () => {
  assert.deepEqual(monthlyDrafts(report, new Date('2026-12-31T23:59:59Z')), []);
  assert.deepEqual(monthlyDrafts(report, new Date('2027-01-02T00:00:00Z')), []);
  assert.equal(monthlyDrafts(report, new Date('2026-12-31T16:00:00-08:00'))[0]?.month, '2026-12');
  assert.throws(() => monthlyDrafts(report, new Date('2027-02-01T00:00:00Z')), /WRONG_MONTH/);
  assert.throws(() => monthlyDrafts(report, new Date('invalid')), /DATE_INVALID/);
});

test('drafts repeat exactly and contain only each placement’s own aggregate figures', () => {
  const drafts = monthlyDrafts(report, first);
  assert.deepEqual(drafts, monthlyDrafts(report, first));
  assert.equal(drafts.length, 3);
  assert.doesNotMatch(JSON.stringify(drafts), /sample-visitor|impression-|click-|totals|visitorId/);
  const header = drafts.find(draft => draft.mailbox === 'header')!;
  assert.match(header.body, /Impressions: 2\nUnique outbound clicks: 2/);
  assert.match(header.body, /\$225\.00/);
  assert.match(header.body, /course example: above/);
  for (const draft of drafts.filter(draft => draft.mailbox !== 'header')) {
    assert.match(draft.body, /Impressions: 1\nUnique outbound clicks: 0/);
    assert.match(draft.body, /cost per click: n\.a\./);
    assert.doesNotMatch(draft.body, /header|225\.00/);
  }
});

test('a missing mailbox blocks the entire batch before any file is written', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'sample-monthly-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const unknown = createMarketingReport({ ...sample, placements: [
    ...sample.placements, { id: 'unapproved', label: 'Other', sampleChargeCents: 0 },
  ] });
  await assert.rejects(queueMonthlyReports(unknown, first, dir), /DESTINATION_UNAPPROVED/);
  assert.deepEqual(await readdir(dir), []);
});

test('local outbox prevents duplicate drafts and refuses conflicting reruns', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'sample-monthly-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  assert.deepEqual(await queueMonthlyReports(report, first, dir), { queued: 3, unchanged: 0 });
  assert.deepEqual(await queueMonthlyReports(report, first, dir), { queued: 0, unchanged: 3 });
  assert.deepEqual(await readdir(join(dir, 'header')), ['2026-12.txt']);
  const changed = createMarketingReport({ ...sample, events: [] });
  await assert.rejects(queueMonthlyReports(changed, first, dir), /DRAFT_CONFLICT/);
  assert.match(await readFile(join(dir, 'header', '2026-12.txt'), 'utf8'), /Impressions: 2/);
});

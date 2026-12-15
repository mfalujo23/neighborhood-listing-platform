import assert from 'node:assert/strict';
import { test } from 'node:test';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';
import { createMarketingReport, type MarketingReportInput, type MarketingReportEvent } from '../../shared/marketing-report.js';

const impression = (id = 'view-1', placementId = 'header', visitorId = 'sample-1', occurredAt = '2026-12-01T00:00:00Z'): MarketingReportEvent =>
  ({ id, type: 'impression', placementId, visitorId, occurredAt });
const click = (id = 'click-1', impressionId = 'view-1', placementId = 'header', visitorId = 'sample-1', occurredAt = '2026-12-01T00:00:01Z'): MarketingReportEvent =>
  ({ id, type: 'outbound_click', impressionId, placementId, visitorId, occurredAt });
const input = (events: MarketingReportEvent[] = [impression(), click()]): MarketingReportInput => ({
  scope: 'classroom-demo', month: '2026-12', placements: [{ id: 'header', label: 'Sample header', sampleChargeCents: 900 }], events,
});

test('monthly report counts distinct visitor-placement clicks and removes identical event retries', () => {
  const data = input([impression(), click(), click(), click('click-2'),
    impression('view-2', 'header', 'sample-2'), click('click-3', 'view-2', 'header', 'sample-2')]);
  const report = createMarketingReport(data);
  assert.equal(report.placements[0]?.impressions, 2);
  assert.equal(report.placements[0]?.uniqueOutboundClicks, 2);
  assert.equal(report.placements[0]?.effectiveCostPerClick, '$4.50');
  assert.equal(report.placements[0]?.comparisonToCourseExample, 'within');
  assert.equal(report.validation.duplicateEventsRemoved, 1);
  assert.ok(!JSON.stringify(report).includes('sample-1'));
  assert.ok(!JSON.stringify(report).includes('click-1'));
});

test('one visitor can count once for each separate placement, not once for every click', () => {
  const data = input([impression(), click(), impression('view-2', 'detail'), click('click-2', 'view-2', 'detail')]);
  data.placements.push({ id: 'detail', label: 'Sample detail', sampleChargeCents: 300 });
  const report = createMarketingReport(data);
  assert.equal(report.totals.uniquePlacementVisitorClicks, 2);
  assert.equal(report.totals.effectiveCostPerClick, '$6.00');
});

test('zero clicks and empty samples display n.a. instead of an invented cost', () => {
  for (const events of [[], [impression()]]) {
    const report = createMarketingReport(input(events));
    assert.equal(report.totals.effectiveCostPerClickCents, null);
    assert.equal(report.totals.effectiveCostPerClick, 'n.a.');
    assert.equal(report.totals.comparisonToCourseExample, 'not applicable');
  }
});

test('UTC month includes its first instant and excludes the next month and prior month', () => {
  const data = input([
    impression('prior', 'header', 'sample-1', '2026-11-30T23:59:59.999Z'),
    impression(), click(),
    impression('next', 'header', 'sample-2', '2027-01-01T00:00:00.000Z'),
    click('next-click', 'next', 'header', 'sample-2', '2027-01-01T00:00:00.001Z'),
  ]);
  const report = createMarketingReport(data);
  assert.equal(report.placements[0]?.impressions, 1);
  assert.equal(report.placements[0]?.uniqueOutboundClicks, 1);
  assert.equal(report.validation.validEventsOutsideMonth, 3);
  assert.equal(report.period.endExclusive, '2027-01-01T00:00:00.000Z');
});

test('a click linked to a valid prior-month impression is counted as unattributed for this report', () => {
  const report = createMarketingReport(input([
    impression('prior', 'header', 'sample-1', '2026-11-30T23:59:59Z'), click('click-1', 'prior'),
  ]));
  assert.equal(report.totals.uniquePlacementVisitorClicks, 0);
  assert.equal(report.validation.clicksWithImpressionOutsideMonth, 1);
});

test('conflicting duplicate IDs stop the report instead of silently overwriting data', () => {
  const data = input([impression(), { ...impression(), visitorId: 'sample-2' }]);
  assert.throws(() => createMarketingReport(data), /EVENT_CONFLICT/);
});

test('orphan, wrong-visitor, wrong-placement and future-impression click links are rejected', () => {
  const invalid = [
    [click()], [impression(), click('click-1', 'view-1', 'header', 'other')],
    [impression(), click('click-1', 'view-1', 'detail')],
    [impression(), click('click-1', 'view-1', 'header', 'sample-1', '2026-11-30T23:59:59Z')],
    [impression(), click(), click('click-2', 'click-1')],
  ];
  for (const events of invalid) {
    const data = input(events);
    data.placements.push({ id: 'detail', label: 'Sample detail', sampleChargeCents: 300 });
    assert.throws(() => createMarketingReport(data), /IMPRESSION_LINK_INVALID/);
  }
});

test('month validation supports leap years and rejects malformed or impossible periods', () => {
  const data = input([]); data.month = '2028-02';
  assert.equal(createMarketingReport(data).period.endExclusive, '2028-03-01T00:00:00.000Z');
  for (const month of ['2026-13', '2026-00', '2026-1', '2026-12-01', '9999-12']) {
    assert.throws(() => createMarketingReport({ ...data, month }), /MONTH_INVALID/);
  }
});

test('invalid dates, local timestamps and offsets cannot silently change the reporting window', () => {
  for (const occurredAt of ['2026-02-30T12:00:00Z', '2026-12-01T00:00:00', '2026-12-01T00:00:00+00:00', '2026-12-01T25:00:00Z']) {
    assert.throws(() => createMarketingReport(input([{ ...impression(), occurredAt }])), /TIME_INVALID/);
  }
});

test('strict schema rejects extra contact data, unknown placements, malformed IDs and live scope', () => {
  assert.throws(() => createMarketingReport({ ...input(), scope: 'production' }), /SCOPE_INVALID/);
  assert.throws(() => createMarketingReport({ ...input(), email: 'not-allowed@example.test' }), /FIELDS_INVALID/);
  assert.throws(() => createMarketingReport(input([{ ...impression(), visitorId: 'person@example.test' }])), /EVENT_INVALID/);
  assert.throws(() => createMarketingReport(input([impression('view-1', 'missing')])), /PLACEMENT_UNKNOWN/);
  assert.throws(() => createMarketingReport(input([{ ...impression(), impressionId: 'unused' }])), /IMPRESSION_LINK_INVALID/);
  assert.throws(() => createMarketingReport({ ...input(), events: [{ ...impression(), email: 'not-allowed@example.test' }] }), /FIELDS_INVALID/);
});

test('sample charges must be nonnegative safe integer cents and safe in total', () => {
  for (const sampleChargeCents of [-1, 1.5, NaN, Infinity, Number.MAX_SAFE_INTEGER + 1]) {
    const data = input(); data.placements[0]!.sampleChargeCents = sampleChargeCents;
    assert.throws(() => createMarketingReport(data), /PLACEMENT_INVALID/);
  }
  const data = input([]);
  data.placements = [{ id: 'first', label: 'First sample', sampleChargeCents: Number.MAX_SAFE_INTEGER },
    { id: 'second', label: 'Second sample', sampleChargeCents: 1 }];
  assert.throws(() => createMarketingReport(data), /CHARGE_TOTAL_UNSAFE/);
});

test('cost calculations round only display cents and compare the exact ratio to the course example', () => {
  const data = input([impression(), click(), impression('view-2', 'header', 'sample-2'), click('click-2', 'view-2', 'header', 'sample-2')]);
  data.placements[0]!.sampleChargeCents = 499;
  const report = createMarketingReport(data);
  assert.equal(report.placements[0]?.effectiveCostPerClick, '$2.50');
  assert.equal(report.placements[0]?.comparisonToCourseExample, 'below');
});

test('bounded input and unique placement IDs prevent unbounded or ambiguous reports', () => {
  assert.throws(() => createMarketingReport({ ...input(), events: Array.from({ length: 10001 }, () => impression()) }), /LIMIT_INVALID/);
  assert.throws(() => createMarketingReport({ ...input(), placements: Array.from({ length: 101 }, () => ({ id: 'a', label: 'Sample', sampleChargeCents: 0 })) }), /LIMIT_INVALID/);
  const data = input(); data.placements.push({ ...data.placements[0]! });
  assert.throws(() => createMarketingReport(data), /PLACEMENT_DUPLICATE/);
});

test('report is deterministic when source events arrive out of order and carries only sample claims', () => {
  const data = input([click(), impression()]);
  assert.deepEqual(createMarketingReport(data), createMarketingReport(input()));
  const report = createMarketingReport(data);
  assert.equal(report.scope, 'classroom-demo');
  assert.match(report.notice, /Charges are examples/);
  assert.match(report.definition, /Both the click and its preceding impression/);
});

test('CLI emits only aggregate JSON and does not write files', async () => {
  const run = promisify(execFile);
  const loader = fileURLToPath(new URL('../node_modules/tsx/dist/cli.mjs', import.meta.url));
  const cli = fileURLToPath(new URL('../../tools/marketing/report.ts', import.meta.url));
  const sample = fileURLToPath(new URL('../../tools/marketing/sample-events.json', import.meta.url));
  const { stdout, stderr } = await run(process.execPath, [loader, cli, '--input', sample], { timeout: 10000 });
  assert.equal(stderr, '');
  const report = JSON.parse(stdout) as ReturnType<typeof createMarketingReport>;
  assert.equal(report.totals.impressions, 4);
  assert.equal(report.totals.uniquePlacementVisitorClicks, 2);
  assert.equal(report.totals.sampleChargeCents, 85000);
  assert.equal(report.scope, 'classroom-demo');
  assert.ok(!stdout.includes('sample-visitor-'));
  await assert.rejects(run(process.execPath, [loader, cli, '--input', cli], { timeout: 10000 }), (error: unknown) => {
    const result = error as { code: number; stdout: string; stderr: string };
    assert.equal(result.code, 1);
    assert.equal(result.stdout, '');
    assert.equal(result.stderr.trim(), 'MARKETING_REPORT_JSON_INVALID');
    return true;
  });
});

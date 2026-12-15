import assert from 'node:assert/strict';
import { test } from 'node:test';
import { evaluateReports } from './verify.mjs';

const axe = () => [{ testEngine: { name: 'axe-core', version: '4.14.1' }, url: 'http://client:8080/', passes: [{ id: 'label' }], violations: [], incomplete: [] }];
const lighthouse = score => ({ categories: { accessibility: { score } }, finalDisplayedUrl: 'http://client:8080/' });

test('accepts the exact required score boundary with no critical violations', () => {
  assert.equal(evaluateReports(axe(), lighthouse(0.9)).passed, true);
});
test('blocks a score below 90', () => {
  assert.equal(evaluateReports(axe(), lighthouse(0.89)).passed, false);
});
test('blocks critical axe violations even when Lighthouse scores 100', () => {
  const report = axe(); report[0].violations.push({ id: 'label', impact: 'critical' });
  assert.equal(evaluateReports(report, lighthouse(1)).passed, false);
});
test('rejects absent or empty executed axe evidence', () => {
  assert.throws(() => evaluateReports([], lighthouse(1)), /AXE_REPORT_INVALID/);
  const report = axe(); report[0].passes = [];
  assert.throws(() => evaluateReports(report, lighthouse(1)), /AXE_REPORT_INVALID/);
});
test('rejects missing scores, a scanner error or reports from a different target', () => {
  assert.throws(() => evaluateReports(axe(), lighthouse(null)), /LIGHTHOUSE_REPORT_INVALID/);
  assert.throws(() => evaluateReports(axe(), { ...lighthouse(1), runtimeError: { code: 'NO_FCP' } }), /LIGHTHOUSE_REPORT_INVALID/);
  const report = axe(); report[0].url = 'https://example.com/';
  assert.throws(() => evaluateReports(report, lighthouse(1)), /AXE_REPORT_INVALID/);
});
test('retains incomplete and other violation counts instead of implying full accessibility', () => {
  const report = axe(); report[0].incomplete.push({ id: 'color-contrast' });
  report[0].violations.push({ id: 'region', impact: 'moderate' });
  const result = evaluateReports(report, lighthouse(0.95));
  assert.equal(result.axeIncompleteCount, 1);
  assert.equal(result.axeViolationCount, 1);
  assert.deepEqual(result.incompleteIds, ['color-contrast']);
});

export function evaluateReports(axeReports, lighthouse) {
  if (!Array.isArray(axeReports) || axeReports.length !== 1) throw new Error('AXE_REPORT_INVALID');
  const axe = axeReports[0];
  if (axe?.testEngine?.name !== 'axe-core' || typeof axe.testEngine.version !== 'string'
    || !Array.isArray(axe.passes) || axe.passes.length === 0
    || !Array.isArray(axe.violations) || !Array.isArray(axe.incomplete)
    || axe.url !== 'http://client:8080/') throw new Error('AXE_REPORT_INVALID');
  const score = lighthouse?.categories?.accessibility?.score;
  if (lighthouse?.runtimeError || !Number.isFinite(score) || score < 0 || score > 1
    || lighthouse.finalDisplayedUrl !== 'http://client:8080/') throw new Error('LIGHTHOUSE_REPORT_INVALID');
  const critical = axe.violations.filter(rule => rule.impact === 'critical').length;
  return {
    passed: score >= 0.9 && critical === 0,
    lighthouseAccessibility: score * 100,
    axeCriticalViolations: critical,
    axeViolationCount: axe.violations.length,
    axeIncompleteCount: axe.incomplete.length,
    violationIds: axe.violations.map(rule => rule.id),
    incompleteIds: axe.incomplete.map(rule => rule.id),
    scope: 'Automated initial-page checks only; incomplete rules and screen-reader behavior still require human review.',
  };
}

export function evaluateAccessibility(axe, lighthouse, expectedUrl) {
  if (axe?.testEngine?.name !== 'axe-core' || typeof axe.testEngine.version !== 'string' || axe.url !== expectedUrl
    || !Array.isArray(axe.passes) || axe.passes.length === 0 || !Array.isArray(axe.violations) || !Array.isArray(axe.incomplete)) throw new Error('AXE_REPORT_INVALID')
  const score = lighthouse?.categories?.accessibility?.score
  if (lighthouse?.runtimeError || lighthouse?.finalDisplayedUrl !== expectedUrl || !Number.isFinite(score) || score < 0 || score > 1) throw new Error('LIGHTHOUSE_REPORT_INVALID')
  const critical = axe.violations.filter(rule => rule.impact === 'critical')
  return {
    passed: score >= 0.9 && critical.length === 0,
    lighthouseAccessibility: score * 100,
    axeCriticalViolations: critical.length,
    axeViolations: axe.violations.map(rule => ({ id: rule.id, impact: rule.impact })),
    axeIncomplete: axe.incomplete.map(rule => rule.id),
  }
}
export function verifyBookingPersistence(before, after) {
  if (!Number.isInteger(before?.totalBookings) || !Number.isInteger(after?.totalBookings)
    || !Number.isInteger(before?.controlledBookings) || !Number.isInteger(after?.controlledBookings)) throw new Error('BOOKING_STATE_INVALID')
  if (after.totalBookings !== before.totalBookings + 1 || after.controlledBookings !== before.controlledBookings + 1) throw new Error('BOOKING_PERSISTENCE_FAILED')
}

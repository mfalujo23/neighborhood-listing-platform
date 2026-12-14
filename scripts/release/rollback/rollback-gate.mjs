// This module has no network, process, database, token or environment access.
// The release runner supplies fresh provider observations and the real smoke helper.
const paths = ['/api/health', '/api/listings', '/api/services']
const sha = /^[a-f0-9]{40}$/
const digest = /^[a-f0-9]{64}$/
const identifier = /^[A-Za-z0-9][A-Za-z0-9_-]{4,99}$/

export class GateError extends Error {
  constructor(code) { super(code); this.name = 'GateError'; this.code = code }
}
const requireCondition = (condition, code) => { if (!condition) throw new GateError(code) }

function validateRelease(release, projectId) {
  requireCondition(release && identifier.test(release.id ?? '') && release.projectId === projectId
    && sha.test(release.commit ?? '') && digest.test(release.sourceDigest ?? ''), 'RELEASE_IDENTITY_INVALID')
}

export function validPassingSmoke(report, release) {
  if (report?.passed !== true || report.scope !== 'hosted read-only HTTP'
    || report.commit !== release.commit || report.sourceDigest !== release.sourceDigest
    || !Array.isArray(report.checks) || report.checks.length !== paths.length) return false
  return paths.every(path => report.checks.filter(check => check?.path === path).length === 1)
    && report.checks.every(check => check.passed === true && check.status === 200 && !check.reason)
}

function identityMatches(observed, expected) {
  return observed?.id === expected.id && observed.projectId === expected.projectId
    && observed.commit === expected.commit && observed.ready === true
}

/**
 * Execute in one serialized release job after gates 1-6 and staging have passed.
 * io.currentProduction and io.deployment must query the provider, not a file supplied by a PR.
 * io.smoke must invoke the real GET-only smoke helper here, not load a prewritten report.
 * io.controls must read the current promotion barrier/held CI lock from trusted configuration.
 */
export async function releaseWithRollback({ config, previous, candidate }, io) {
  const origin = new URL(config.productionOrigin)
  requireCondition(origin.protocol === 'https:' && origin.pathname === '/' && !origin.search
    && !origin.hash && !origin.username && !origin.password && !origin.port, 'PRODUCTION_ORIGIN_INVALID')
  requireCondition(identifier.test(config.projectId ?? '') && config.plan === 'hobby'
    && typeof config.productionBranch === 'string' && config.productionBranch.length > 0
    && config.productionBranch.length <= 200 && !/[\s\u0000-\u001f]/.test(config.productionBranch), 'PROJECT_CONFIG_INVALID')
  requireCondition(Number.isInteger(config.pollAttempts) && config.pollAttempts >= 1 && config.pollAttempts <= 30
    && Number.isInteger(config.pollDelayMs) && config.pollDelayMs >= 0 && config.pollDelayMs <= 5000, 'POLL_LIMIT_INVALID')
  validateRelease(previous, config.projectId)
  validateRelease(candidate, config.projectId)
  requireCondition(previous.id !== candidate.id, 'DISTINCT_DEPLOYMENTS_REQUIRED')
  for (const name of ['controls', 'currentProduction', 'deployment', 'smoke', 'promote', 'promotionStatus', 'rollback', 'rollbackStatus', 'wait', 'now']) {
    requireCondition(typeof io[name] === 'function', 'PROVIDER_ADAPTER_INCOMPLETE')
  }
  const events = []
  const controls = async () => {
    let state
    try { state = await io.controls() } catch { throw new GateError('PROMOTION_CONTROLS_UNAVAILABLE') }
    requireCondition(state?.projectId === config.projectId && state.productionBranch === config.productionBranch
      && state.independentPromotionBlocked === true && state.releaseLockHeld === true
      && Number.isFinite(state.checkedAt) && io.now() - state.checkedAt >= 0
      && io.now() - state.checkedAt <= 30000, 'PROMOTION_BARRIER_REQUIRED')
  }
  const smoke = async (release, base = origin.origin) => {
    try {
      const report = await io.smoke({ base, commit: release.commit, digest: release.sourceDigest })
      return validPassingSmoke(report, release)
    } catch { return false }
  }
  const observe = async () => {
    try { return await io.currentProduction() } catch { return null }
  }
  const waitFor = async expected => {
    for (let attempt = 0; attempt < config.pollAttempts; attempt++) {
      const current = await observe()
      if (identityMatches(current, expected)) return true
      if (current && current.id !== candidate.id && current.id !== previous.id) return false
      if (attempt + 1 < config.pollAttempts) await io.wait(config.pollDelayMs)
    }
    return false
  }
  const failed = (recovery, reason) => ({ candidateState: 'failed', exitCode: 1, candidateId: candidate.id,
    recovery, previousId: previous.id, reason, events, databaseRollbackPerformed: false })

  await controls()
  requireCondition(identityMatches(await observe(), previous), 'PREVIOUS_NOT_CURRENT')
  let staged
  try { staged = await io.deployment(candidate.id) } catch { throw new GateError('CANDIDATE_INSPECTION_FAILED') }
  requireCondition(identityMatches(staged, candidate) && staged.target === 'production'
    && staged.domainsAssigned === false, 'CANDIDATE_NOT_STAGED_PRODUCTION')
  let stagedOrigin
  try { stagedOrigin = new URL(staged.url) } catch { throw new GateError('STAGED_ORIGIN_INVALID') }
  requireCondition(stagedOrigin.protocol === 'https:' && stagedOrigin.hostname.endsWith('.vercel.app')
    && stagedOrigin.pathname === '/' && !stagedOrigin.search && !stagedOrigin.hash
    && !stagedOrigin.username && !stagedOrigin.password && !stagedOrigin.port
    && stagedOrigin.origin !== origin.origin, 'STAGED_ORIGIN_INVALID')
  requireCondition(await smoke(previous), 'PREVIOUS_NOT_FRESHLY_VERIFIED')
  if (!await smoke(candidate, stagedOrigin.origin)) return failed('not-needed', 'STAGED_SMOKE_FAILED')
  await controls()
  requireCondition(identityMatches(await observe(), previous), 'PREVIOUS_CHANGED_BEFORE_PROMOTION')

  // Under the held single-writer barrier, previous is the immediate prior Hobby target.
  // No arbitrary older deployment or plan-upgrade fallback is used.
  try { await io.promote(candidate.id); events.push('promotion-request-returned') }
  catch { events.push('promotion-request-uncertain') }
  try { await io.promotionStatus(); events.push('promotion-status-returned') }
  catch { events.push('promotion-status-uncertain') }
  if (!await waitFor(candidate)) return failed('unconfirmed', 'PROMOTION_OUTCOME_UNCONFIRMED')

  // Promotion must not remove the durable Git-build barrier.
  try { await controls() } catch { return failed('unconfirmed', 'PROMOTION_CONTROLS_CHANGED') }

  const candidatePassed = await smoke(candidate)
  if (candidatePassed && !config.expectedSmokeFailure) {
    if (!identityMatches(await observe(), candidate)) return failed('unconfirmed', 'PRODUCTION_CHANGED_AFTER_SMOKE')
    return { candidateState: 'passed', exitCode: 0, candidateId: candidate.id, recovery: 'not-needed',
      previousId: previous.id, events, databaseRollbackPerformed: false }
  }
  events.push(candidatePassed ? 'controlled-drill-did-not-fail' : 'candidate-smoke-failed')
  try { await controls() } catch { return failed('unconfirmed', 'RECOVERY_CONTROLS_UNAVAILABLE') }
  const current = await observe()
  if (identityMatches(current, candidate)) {
    // Request once. A command timeout does not cancel Vercel's rollback.
    try { await io.rollback(previous.id); events.push('rollback-request-returned') }
    catch { events.push('rollback-request-uncertain') }
    try { await io.rollbackStatus(); events.push('rollback-status-returned') }
    catch { events.push('rollback-status-uncertain') }
  } else if (!identityMatches(current, previous)) {
    return failed('unconfirmed', 'PRODUCTION_CHANGED_BEFORE_ROLLBACK')
  }
  if (!await waitFor(previous)) return failed('unconfirmed', 'ROLLBACK_OUTCOME_UNCONFIRMED')
  try { await controls() } catch { return failed('unconfirmed', 'RECOVERY_CONTROLS_CHANGED') }
  if (!await smoke(previous)) return failed('unhealthy', 'RECOVERY_SMOKE_FAILED')
  if (!identityMatches(await observe(), previous)) return failed('unconfirmed', 'PRODUCTION_CHANGED_AFTER_RECOVERY')
  events.push('previous-deployment-recovery-verified')
  // Recovery protects production; it does not approve the rejected candidate.
  return failed('verified', candidatePassed ? 'DRILL_DID_NOT_TRIGGER' : 'CANDIDATE_SMOKE_FAILED')
}

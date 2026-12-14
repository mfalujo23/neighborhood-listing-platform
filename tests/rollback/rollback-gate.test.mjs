import test from 'node:test'
import assert from 'node:assert/strict'
import { releaseWithRollback, validPassingSmoke } from '../../scripts/release/rollback/rollback-gate.mjs'

const previous = { id: 'previous_test_deployment', projectId: 'prj_test_coursework', commit: 'a'.repeat(40), sourceDigest: '1'.repeat(64) }
const candidate = { id: 'candidate_test_deployment', projectId: previous.projectId, commit: 'b'.repeat(40), sourceDigest: '2'.repeat(64) }
const config = { projectId: previous.projectId, plan: 'hobby', productionBranch: 'setup/mfalujo23-lab1-remediation', productionOrigin: 'https://coursework.example/', pollAttempts: 3, pollDelayMs: 1 }
const payload = () => structuredClone({ config, previous, candidate })
const report = (release, passed = true) => ({ passed, scope: 'hosted read-only HTTP', commit: release.commit, sourceDigest: release.sourceDigest,
  checks: ['/api/health', '/api/listings', '/api/services'].map(path => ({ path, passed, status: passed ? 200 : 503, ...(passed ? {} : { reason: 'HTTP_STATUS' }) })) })
const observed = release => ({ ...release, ready: true })
function harness() {
  const state = { current: observed(previous), calls: [], candidatePassed: false, recoveryPassed: true, smokeCount: 0 }
  const io = {
    now: () => 100000,
    controls: async () => ({ projectId: config.projectId, productionBranch: config.productionBranch, independentPromotionBlocked: true, releaseLockHeld: true, checkedAt: 100000 }),
    currentProduction: async () => state.current,
    deployment: async id => ({ ...observed(candidate), id, target: 'production', domainsAssigned: false, url: 'https://staged-test.vercel.app' }),
    smoke: async request => {
      state.calls.push(['smoke', request]); state.smokeCount++
      return report(request.commit === previous.commit ? previous : candidate, request.commit === previous.commit ? state.smokeCount === 1 || state.recoveryPassed : request.base === 'https://staged-test.vercel.app' || state.candidatePassed)
    },
    promote: async id => { state.calls.push(['promote', id]); state.current = observed(candidate) },
    promotionStatus: async () => { state.calls.push(['promotionStatus']) },
    rollback: async id => { state.calls.push(['rollback', id]); state.current = observed(previous) },
    rollbackStatus: async () => { state.calls.push(['rollbackStatus']) },
    wait: async ms => { state.calls.push(['wait', ms]) },
  }
  return { state, io, mutations: () => state.calls.filter(([name]) => ['promote', 'rollback'].includes(name)) }
}

test('failed candidate restores exact previous deployment and remains failed', async () => {
  const h = harness(); const result = await releaseWithRollback(payload(), h.io)
  assert.equal(result.recovery, 'verified'); assert.equal(result.candidateState, 'failed'); assert.equal(result.exitCode, 1)
  assert.deepEqual(h.mutations(), [['promote', candidate.id], ['rollback', previous.id]])
  assert.deepEqual(h.state.calls.filter(([name]) => name === 'smoke').map(([, request]) => request.commit), [previous.commit, candidate.commit, candidate.commit, previous.commit])
  assert.equal(result.databaseRollbackPerformed, false)
})
test('passing source-bound candidate requires no rollback', async () => {
  const h = harness(); h.state.candidatePassed = true
  const result = await releaseWithRollback(payload(), h.io)
  assert.equal(result.exitCode, 0); assert.equal(result.recovery, 'not-needed'); assert.equal(h.mutations().length, 1)
})
for (const [name, alter] of [
  ['empty checks', r => { r.checks = [] }],
  ['duplicate checks', r => { r.checks[2] = r.checks[1] }],
  ['wrong source', r => { r.commit = previous.commit }],
  ['wrong digest', r => { r.sourceDigest = previous.sourceDigest }],
  ['local-only report', r => { r.scope = 'local production server' }],
  ['masked failed endpoint', r => { r.checks[1].passed = false }],
  ['wrong HTTP status', r => { r.checks[1].status = 500 }],
]) test(`rejects candidate success with ${name}`, async () => {
  const h = harness(); const realSmoke = h.io.smoke
  h.io.smoke = async request => {
    if (request.commit !== candidate.commit || request.base === 'https://staged-test.vercel.app') return realSmoke(request)
    const r = report(candidate); alter(r); return r
  }
  const result = await releaseWithRollback(payload(), h.io)
  assert.equal(result.recovery, 'verified'); assert.equal(result.exitCode, 1)
})
test('does not promote without freshly verified previous deployment', async () => {
  const h = harness(); h.io.smoke = async () => report(previous, false)
  await assert.rejects(releaseWithRollback(payload(), h.io), /PREVIOUS_NOT_FRESHLY_VERIFIED/)
  assert.deepEqual(h.mutations(), [])
})
for (const [name, change] of [
  ['independent promotion enabled', s => { s.independentPromotionBlocked = false }],
  ['release lock missing', s => { s.releaseLockHeld = false }],
  ['stale control receipt', s => { s.checkedAt = 60000 }],
  ['wrong production branch', s => { s.productionBranch = 'main' }],
]) test(`refuses release when ${name}`, async () => {
  const h = harness(); const original = h.io.controls
  h.io.controls = async () => { const s = await original(); change(s); return s }
  await assert.rejects(releaseWithRollback(payload(), h.io), /PROMOTION_BARRIER_REQUIRED/)
  assert.deepEqual(h.mutations(), [])
})
for (const [name, change] of [
  ['different project', s => { s.projectId = 'prj_another_project' }],
  ['preview build', s => { s.target = 'preview' }],
  ['already aliased', s => { s.domainsAssigned = true }],
  ['unready build', s => { s.ready = false }],
]) test(`refuses ${name} candidate`, async () => {
  const h = harness(); const original = h.io.deployment
  h.io.deployment = async id => { const s = await original(id); change(s); return s }
  await assert.rejects(releaseWithRollback(payload(), h.io), /CANDIDATE_NOT_STAGED_PRODUCTION/)
  assert.deepEqual(h.mutations(), [])
})
test('Hobby checkpoint must be current immediately before promotion', async () => {
  const h = harness(); let reads = 0; const original = h.io.currentProduction
  h.io.currentProduction = async () => ++reads === 2 ? observed({ ...previous, id: 'other_deployment' }) : original()
  await assert.rejects(releaseWithRollback(payload(), h.io), /PREVIOUS_CHANGED_BEFORE_PROMOTION/)
  assert.deepEqual(h.mutations(), [])
})
test('promotion timeout can complete; subsequent failed smoke still rolls back', async () => {
  const h = harness(); h.io.promote = async id => { h.state.calls.push(['promote', id]); h.state.current = observed(candidate); throw new Error('private CLI output must not escape') }
  const result = await releaseWithRollback(payload(), h.io)
  assert.equal(result.recovery, 'verified'); assert.ok(result.events.includes('promotion-request-uncertain'))
  assert.ok(!JSON.stringify(result).includes('private CLI'))
})
test('unconfirmed promotion does not assume cancellation or issue competing rollback', async () => {
  const h = harness(); h.io.promote = async id => { h.state.calls.push(['promote', id]); throw new Error('timeout') }
  const result = await releaseWithRollback(payload(), h.io)
  assert.equal(result.reason, 'PROMOTION_OUTCOME_UNCONFIRMED'); assert.equal(result.exitCode, 1); assert.equal(h.mutations().length, 1)
})
test('rollback timeout is reconciled with provider identity and recovery smoke', async () => {
  const h = harness(); h.io.rollback = async id => { h.state.calls.push(['rollback', id]); throw new Error('timeout') }
  h.io.rollbackStatus = async () => { h.state.calls.push(['rollbackStatus']); h.state.current = observed(previous) }
  const result = await releaseWithRollback(payload(), h.io)
  assert.equal(result.recovery, 'verified'); assert.equal(h.mutations().filter(([name]) => name === 'rollback').length, 1)
})
test('rollback command success without restored identity is not recovery', async () => {
  const h = harness(); h.io.rollback = async id => { h.state.calls.push(['rollback', id]) }
  const result = await releaseWithRollback(payload(), h.io)
  assert.equal(result.recovery, 'unconfirmed'); assert.equal(result.reason, 'ROLLBACK_OUTCOME_UNCONFIRMED')
})
test('restored deployment with failed smoke remains unhealthy and candidate failed', async () => {
  const h = harness(); h.state.recoveryPassed = false
  const result = await releaseWithRollback(payload(), h.io)
  assert.equal(result.recovery, 'unhealthy'); assert.equal(result.exitCode, 1)
})
test('third-party promotion is never overwritten by rollback', async () => {
  const h = harness(); const original = h.io.smoke
  h.io.smoke = async request => { const result = await original(request); if (request.commit === candidate.commit && request.base !== 'https://staged-test.vercel.app') h.state.current = observed({ ...previous, id: 'another_deployment' }); return result }
  const result = await releaseWithRollback(payload(), h.io)
  assert.equal(result.reason, 'PRODUCTION_CHANGED_BEFORE_ROLLBACK'); assert.equal(h.mutations().length, 1)
})
test('already restored previous deployment is verified without another rollback request', async () => {
  const h = harness(); const original = h.io.smoke
  h.io.smoke = async request => { const result = await original(request); if (request.commit === candidate.commit && request.base !== 'https://staged-test.vercel.app') h.state.current = observed(previous); return result }
  const result = await releaseWithRollback(payload(), h.io)
  assert.equal(result.recovery, 'verified'); assert.equal(h.mutations().length, 1)
})
test('production change during recovery invalidates the recovery claim', async () => {
  const h = harness(); const original = h.io.smoke
  h.io.smoke = async request => { const result = await original(request); if (h.state.smokeCount === 4) h.state.current = observed(candidate); return result }
  const result = await releaseWithRollback(payload(), h.io)
  assert.equal(result.reason, 'PRODUCTION_CHANGED_AFTER_RECOVERY'); assert.equal(result.exitCode, 1)
})
test('lost controls after candidate failure prevent uncoordinated rollback', async () => {
  const h = harness(); let checks = 0; const original = h.io.controls
  h.io.controls = async () => { const s = await original(); if (++checks === 4) s.releaseLockHeld = false; return s }
  const result = await releaseWithRollback(payload(), h.io)
  assert.equal(result.reason, 'RECOVERY_CONTROLS_UNAVAILABLE'); assert.equal(h.mutations().length, 1)
})

test('an ineffective controlled drill still restores the previous deployment and cannot pass', async () => {
  const h = harness(); h.state.candidatePassed = true
  const input = payload(); input.config.expectedSmokeFailure = true
  const result = await releaseWithRollback(input, h.io)
  assert.equal(result.exitCode, 1); assert.equal(result.reason, 'DRILL_DID_NOT_TRIGGER')
  assert.deepEqual(h.mutations(), [['promote', candidate.id], ['rollback', previous.id]])
})
test('smoke helper exception triggers rollback without exposing error content', async () => {
  const h = harness(); const original = h.io.smoke
  h.io.smoke = async request => { if (request.commit === candidate.commit && request.base !== 'https://staged-test.vercel.app') throw new Error('private provider response'); return original(request) }
  const result = await releaseWithRollback(payload(), h.io)
  assert.equal(result.recovery, 'verified'); assert.ok(!JSON.stringify(result).includes('private provider'))
})
test('invalid origin and identical deployment IDs are refused before I/O', async () => {
  const h = harness(); const input = payload(); input.config.productionOrigin = 'http://coursework.example/'
  await assert.rejects(releaseWithRollback(input, h.io), /PRODUCTION_ORIGIN_INVALID/)
  input.config.productionOrigin = config.productionOrigin; input.candidate.id = previous.id
  await assert.rejects(releaseWithRollback(input, h.io), /DISTINCT_DEPLOYMENTS_REQUIRED/)
  assert.deepEqual(h.state.calls, [])
})
test('passing Boolean alone never satisfies the smoke contract', () => {
  assert.equal(validPassingSmoke({ passed: true }, candidate), false)
})
test('failed staged URL smoke never promotes the candidate', async () => {
  const h = harness(); const original = h.io.smoke
  h.io.smoke = request => request.base === 'https://staged-test.vercel.app' ? report(candidate, false) : original(request)
  const result = await releaseWithRollback(payload(), h.io)
  assert.equal(result.reason, 'STAGED_SMOKE_FAILED'); assert.equal(result.exitCode, 1)
  assert.deepEqual(h.mutations(), [])
})
test('unexpected staged origin is rejected before promotion', async () => {
  const h = harness(); const original = h.io.deployment
  h.io.deployment = async id => ({ ...await original(id), url: 'https://attacker.example/' })
  await assert.rejects(releaseWithRollback(payload(), h.io), /STAGED_ORIGIN_INVALID/)
  assert.deepEqual(h.mutations(), [])
})

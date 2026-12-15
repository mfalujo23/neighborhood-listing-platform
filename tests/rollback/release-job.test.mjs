import test from 'node:test'
import assert from 'node:assert/strict'
import { verifyEvidence, runReleaseJob, stagedFetch } from '../../scripts/release/rollback/release-job.mjs'
import { workloadToken } from '../../scripts/release/rollback/workload-token.mjs'

const manifest = { digest: '1'.repeat(64), files: [{ path: 'source.ts', sha256: '2'.repeat(64) }], workflows: [{ path: '.github/workflows/test.yml', sha256: '3'.repeat(64) }] }
const summary = { passed: true, sourceDigest: manifest.digest, failureDemonstrationsRequested: true, localOnly: true,
  results: [['core-flow', 0], ['accessibility', 0], ['smoke', 0], ['accessibility', 1, 'A11Y_GATE_FAILED'],
    ['smoke', 1, 'SMOKE_FAILED'], ['core-flow', 1, 'BOOKING_PERSISTENCE_FAILED']].map(([name, code, error]) =>
    ({ command: `node scripts/release/${name}.mjs --example`, expectedExit: code, actualExit: code, blockingError: error })) }
test('artifact binding rejects different source, workflow, failure results and missing tests', () => {
  assert.doesNotThrow(() => verifyEvidence({ manifest, measured: manifest, summary }))
  const candidates = [
    { ...manifest, digest: 'a'.repeat(64) }, { ...manifest, workflows: [] }, { ...manifest, files: [] },
  ]
  for (const measured of candidates) assert.throws(() => verifyEvidence({ manifest, measured, summary }))
  for (const changed of [{ ...summary, results: [] }, { ...summary, failureDemonstrationsRequested: false },
    { ...summary, results: summary.results.map(row => ({ ...row, actualExit: 0 })) }]) {
    assert.throws(() => verifyEvidence({ manifest, measured: manifest, summary: changed }))
  }
})
test('staged workload token is restricted to three GET paths on the verified origin and never redirected', async () => {
  const calls = []
  const fetchImpl = stagedFetch({ stagedOrigin: 'https://candidate.vercel.app', oidcToken: 'synthetic.token.only',
    fetchImpl: async (url, options) => { calls.push({ url, options }); return Response.json({}) } })
  await fetchImpl('https://candidate.vercel.app/api/health', { redirect: 'follow', method: 'POST' })
  assert.equal(calls[0].options.redirect, 'error'); assert.equal(calls[0].options.method, 'GET')
  assert.equal(calls[0].options.headers['x-vercel-trusted-oidc-idp-token'], 'synthetic.token.only')
  for (const url of ['https://other.vercel.app/api/health', 'https://candidate.vercel.app/api/private', 'https://candidate.vercel.app/api/health?x=1']) {
    assert.throws(() => fetchImpl(url), /STAGED_REQUEST_INVALID/)
  }
  assert.equal(calls.length, 1)
})
test('GitHub OIDC uses the reviewed audience and never propagates token-bearing failures', async () => {
  const context = { requestUrl: 'https://runner.actions.githubusercontent.com/oidc?api-version=2', requestToken: 'synthetic-job-token', audience: 'https://github.com/mfalujo23' }
  const token = await workloadToken({ ...context, fetchImpl: async (url, options) => {
    assert.equal(url.searchParams.get('audience'), context.audience); assert.equal(options.redirect, 'error')
    assert.equal(options.headers.Authorization, 'Bearer synthetic-job-token')
    return Response.json({ value: 'synthetic.identity.token' })
  } })
  assert.equal(token, 'synthetic.identity.token')
  await assert.rejects(workloadToken({ ...context, requestUrl: 'https://attacker.test/oidc' }), /OIDC_REQUEST_CONTEXT_INVALID/)
  await assert.rejects(workloadToken({ ...context, fetchImpl: async () => { throw new Error('synthetic-job-token') } }), error => error.message === 'WORKLOAD_IDENTITY_UNAVAILABLE')
})

const previous = { id: 'previous_test_release', projectId: 'prj_test_coursework', commit: 'a'.repeat(40), sourceDigest: '1'.repeat(64) }
const candidate = { id: 'candidate_test_release', projectId: previous.projectId, commit: 'b'.repeat(40), sourceDigest: '2'.repeat(64),
  ready: true, target: 'production', domainsAssigned: false, url: 'https://candidate.vercel.app' }
const config = { projectId: previous.projectId, commit: candidate.commit, plan: 'hobby', productionBranch: 'setup/example',
  productionOrigin: 'https://coursework.example', pollAttempts: 2, pollDelayMs: 0 }
const report = (request, passed) => ({ passed, scope: 'hosted read-only HTTP', commit: request.commit, sourceDigest: request.digest,
  checks: ['/api/health', '/api/listings', '/api/services'].map(path => ({ path, passed, status: passed ? 200 : 503 })) })
function harness() {
  let current = { ...previous, ready: true }
  const changes = [], stageRequests = []
  let drill = false
  const io = { controls: async () => ({ projectId: config.projectId, productionBranch: config.productionBranch,
    independentPromotionBlocked: true, releaseLockHeld: true, checkedAt: 100 }), now: () => 100, wait: async () => {},
    currentProduction: async () => current, deployment: async () => ({ ...candidate }),
    stage: async request => { stageRequests.push(request); drill = Boolean(request.drillOrigin); return { url: candidate.url } },
    smoke: async request => report(request, !(drill && request.base === config.productionOrigin && current.id === candidate.id)),
    promote: async id => { changes.push(['promote', id]); current = candidate }, promotionStatus: async () => {},
    rollback: async id => { changes.push(['rollback', id]); current = { ...previous, ready: true } }, rollbackStatus: async () => {},
  }
  return { io, changes, stageRequests }
}
test('bootstrap stage-only verifies its URL but cannot promote or call rollback', async () => {
  const h = harness()
  const result = await runReleaseJob({ mode: 'stage-only', config, previous: { ...previous, sourceDigest: undefined }, sourceDigest: candidate.sourceDigest }, h.io)
  assert.equal(result.candidateState, 'staged-only'); assert.equal(result.productionChanged, false)
  assert.deepEqual(h.changes, []); assert.equal(h.stageRequests[0].drillOrigin, undefined)
})
test('explicit drill injects only the production origin and preserves failed candidate after real recovery', async () => {
  const h = harness()
  const result = await runReleaseJob({ mode: 'rollback-drill', config, previous, sourceDigest: candidate.sourceDigest }, h.io)
  assert.equal(h.stageRequests[0].drillOrigin, config.productionOrigin)
  assert.equal(result.exitCode, 1); assert.equal(result.hostedRollbackVerified, true)
  assert.deepEqual(h.changes, [['promote', candidate.id], ['rollback', previous.id]])
})
test('ordinary release has no fault flag and does not roll back a passing candidate', async () => {
  const h = harness()
  const result = await runReleaseJob({ mode: 'release', config, previous, sourceDigest: candidate.sourceDigest }, h.io)
  assert.equal(result.exitCode, 0); assert.equal(h.stageRequests[0].drillOrigin, undefined)
  assert.deepEqual(h.changes, [['promote', candidate.id]])
})
test('baseline identity change or failed initial baseline smoke prevents even staging', async () => {
  for (const alter of [h => { h.io.currentProduction = async () => candidate }, h => { h.io.smoke = async request => report(request, false) }]) {
    const h = harness(); alter(h)
    await assert.rejects(runReleaseJob({ mode: 'release', config, previous, sourceDigest: candidate.sourceDigest }, h.io))
    assert.deepEqual(h.stageRequests, [])
  }
})

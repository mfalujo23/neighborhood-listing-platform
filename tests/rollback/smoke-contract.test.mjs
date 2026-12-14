// Integration with the neighboring release candidate, read-only and with injected HTTP.
import test from 'node:test'
import assert from 'node:assert/strict'
import { smoke } from '../../scripts/release/smoke.mjs'
import { releaseWithRollback } from '../../scripts/release/rollback/rollback-gate.mjs'

test('real smoke helper contract rejects failed hosted listings and verifies previous-source recovery', async () => {
  const previous = { id: 'previous_contract', projectId: 'prj_coursework_contract', commit: 'a'.repeat(40), sourceDigest: '1'.repeat(64) }
  const candidate = { id: 'candidate_contract', projectId: previous.projectId, commit: 'b'.repeat(40), sourceDigest: '2'.repeat(64) }
  const config = { projectId: previous.projectId, plan: 'hobby', productionBranch: 'setup/mfalujo23-lab1-remediation', productionOrigin: 'https://coursework.example/', pollAttempts: 2, pollDelayMs: 0 }
  let current = previous
  const requests = [], changes = []
  const fetchImpl = async (url, options) => {
    assert.ok(['https://coursework.example', 'https://staged-test.vercel.app'].includes(url.origin))
    assert.equal(options.redirect, 'error'); assert.equal(options.cache, 'no-store')
    assert.ok(options.method === undefined || options.method === 'GET')
    const serving = url.origin === 'https://staged-test.vercel.app' ? candidate : current
    requests.push([url.pathname, serving.id])
    if (url.pathname === '/api/health') return Response.json({ status: 'ok', level: 'liveness', commit: serving.commit, sourceDigest: serving.sourceDigest })
    if (url.pathname === '/api/listings') return current.id === candidate.id && url.origin !== 'https://staged-test.vercel.app'
      ? Response.json({ error: 'controlled failure' }, { status: 503 })
      : Response.json({ data: [{ id: '11111111-1111-4111-8111-111111111111', approved: true, street: 'Classroom record', city: 'Classroom', price: 100 }] })
    if (url.pathname === '/api/services') return Response.json({ data: [{ id: '22222222-2222-4222-8222-222222222222', title: 'Classroom service', hourly_rate: 10, duration_minutes: 30, coverage_radius_miles: 1 }] })
    throw Error('Unexpected request')
  }
  const io = {
    controls: async () => ({ projectId: config.projectId, productionBranch: config.productionBranch, independentPromotionBlocked: true, releaseLockHeld: true, checkedAt: 10 }),
    now: () => 10, wait: async () => {},
    currentProduction: async () => ({ ...current, ready: true }),
    deployment: async () => ({ ...candidate, ready: true, target: 'production', domainsAssigned: false, url: 'https://staged-test.vercel.app' }),
    smoke: request => smoke({ ...request, fetchImpl }),
    promote: async id => { changes.push(['promote', id]); current = candidate },
    promotionStatus: async () => {},
    rollback: async id => { changes.push(['rollback', id]); current = previous },
    rollbackStatus: async () => {},
  }
  const result = await releaseWithRollback({ config, previous, candidate }, io)
  assert.equal(result.exitCode, 1); assert.equal(result.recovery, 'verified')
  assert.equal(result.candidateState, 'failed')
  assert.deepEqual(changes, [['promote', candidate.id], ['rollback', previous.id]])
  assert.equal(requests.length, 12)
  assert.deepEqual(requests.map(([, id]) => id), [previous.id, previous.id, previous.id, candidate.id, candidate.id, candidate.id, candidate.id, candidate.id, candidate.id, previous.id, previous.id, previous.id])
})

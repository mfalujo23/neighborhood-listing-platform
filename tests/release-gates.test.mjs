import test from 'node:test'
import assert from 'node:assert/strict'
import { evaluateAccessibility, verifyBookingPersistence } from '../scripts/release/criteria.mjs'
import { smoke, validateTarget } from '../scripts/release/smoke.mjs'

const url = 'http://127.0.0.1:3058/services'
const axe = { testEngine: { name: 'axe-core', version: '4.14.1' }, url, passes: [{}], violations: [], incomplete: [] }
const lighthouse = { finalDisplayedUrl: url, categories: { accessibility: { score: 1 } } }
test('Accessibility accepts executed matching reports at the threshold', () => {
  assert.equal(evaluateAccessibility(axe, { ...lighthouse, categories: { accessibility: { score: 0.9 } } }, url).passed, true)
})
test('A critical rule or score below 90 blocks accessibility', () => {
  assert.equal(evaluateAccessibility({ ...axe, violations: [{ id: 'label', impact: 'critical' }] }, lighthouse, url).passed, false)
  assert.equal(evaluateAccessibility(axe, { ...lighthouse, categories: { accessibility: { score: 0.89 } } }, url).passed, false)
})
test('Missing, empty, wrong-route and failed reports cannot count as passes', () => {
  for (const bad of [null, {}, { ...axe, passes: [] }, { ...axe, url: 'https://other.invalid/' }]) assert.throws(() => evaluateAccessibility(bad, lighthouse, url), /AXE_REPORT_INVALID/)
  for (const bad of [null, {}, { ...lighthouse, runtimeError: { code: 'FAILED' } }, { ...lighthouse, finalDisplayedUrl: url + '/wrong' }]) assert.throws(() => evaluateAccessibility(axe, bad, url), /LIGHTHOUSE_REPORT_INVALID/)
})
test('Incomplete accessibility rules remain visible', () => {
  assert.deepEqual(evaluateAccessibility({ ...axe, incomplete: [{ id: 'color-contrast' }] }, lighthouse, url).axeIncomplete, ['color-contrast'])
})
test('Booking receipt without exactly one persisted matching row fails', () => {
  const before = { totalBookings: 1, controlledBookings: 0 }
  verifyBookingPersistence(before, { totalBookings: 2, controlledBookings: 1 })
  for (const after of [before, { totalBookings: 2, controlledBookings: 0 }, { totalBookings: 3, controlledBookings: 2 }]) assert.throws(() => verifyBookingPersistence(before, after), /BOOKING_PERSISTENCE_FAILED/)
  assert.throws(() => verifyBookingPersistence({}, {}), /BOOKING_STATE_INVALID/)
})
const digest = 'a'.repeat(64)
test('Hosted smoke requires HTTPS, an exact commit and digest, without credentials or query', () => {
  for (const base of ['http://public.invalid', 'https://public.invalid/path', 'https://u:p@public.invalid', 'https://public.invalid/?token=x']) assert.throws(() => validateTarget(base, 'b'.repeat(40), digest), /SMOKE_ORIGIN_INVALID/)
  assert.throws(() => validateTarget('https://public.invalid', 'local', digest), /SMOKE_COMMIT_REQUIRED/)
  assert.throws(() => validateTarget('https://public.invalid', 'b'.repeat(40), 'invalid'), /SMOKE_SOURCE_DIGEST_REQUIRED/)
})
function responses(overrides = {}) {
  return async url => {
    const path = new URL(url).pathname
    const bodies = {
      '/api/health': { status: 'ok', level: 'liveness', commit: 'local', sourceDigest: digest },
      '/api/listings': { data: [{ id: '10000000-0000-4000-8000-000000000001', approved: true, street: '20 Example Way', city: 'Test City', price: 600000 }] },
      '/api/services': { data: [{ id: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb2', title: 'Fictional home inspection', hourly_rate: 75, duration_minutes: 60, coverage_radius_miles: 10 }] },
    }
    const body = overrides[path] ?? bodies[path]
    return Response.json(body)
  }
}
test('Smoke checks source version and both public data contracts', async () => {
  const options = { base: 'http://127.0.0.1:3058', commit: 'local', digest }
  assert.equal((await smoke({ ...options, fetchImpl: responses() })).passed, true)
  assert.equal((await smoke({ ...options, digest: 'c'.repeat(64), fetchImpl: responses() })).passed, false)
  assert.equal((await smoke({ ...options, fetchImpl: responses({ '/api/listings': { data: [] } }) })).passed, false)
  assert.equal((await smoke({ ...options, fetchImpl: responses({ '/api/services': { data: [{ client_email: 'private@example.test' }] } }) })).passed, false)
})
test('HTTP and transport failures stop smoke without retaining provider bodies', async () => {
  const options = { base: 'http://127.0.0.1:3058', commit: 'local', digest }
  const status = await smoke({ ...options, fetchImpl: async () => new Response('private provider body', { status: 503 }) })
  assert.equal(status.passed, false)
  assert.ok(!JSON.stringify(status).includes('private provider body'))
  assert.equal((await smoke({ ...options, fetchImpl: async () => { throw new Error('private transport detail') } })).passed, false)
})

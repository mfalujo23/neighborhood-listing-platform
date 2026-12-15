import test from 'node:test'
import assert from 'node:assert/strict'
import { releaseHealth } from '../../src/lib/release-health.ts'

const source = { commit: 'a'.repeat(40), sourceDigest: '1'.repeat(64) }
test('ordinary release keeps health available at preview and production', () => {
  for (const url of ['https://candidate.vercel.app/api/health', 'https://coursework.example/api/health']) {
    assert.equal(releaseHealth(url, source).status, 200)
  }
})
test('controlled drill causes real 503 only at the exact configured production origin', () => {
  const drill = { ...source, drillOrigin: 'https://coursework.example' }
  assert.equal(releaseHealth('https://candidate.vercel.app/api/health', drill).status, 200)
  assert.equal(releaseHealth('https://coursework.example/api/health', drill).status, 503)
  assert.equal(releaseHealth('https://coursework.example.attacker.test/api/health', drill).status, 200)
})
test('health refuses conflicting source identity and supports unchanged local verification', () => {
  assert.equal(releaseHealth('https://coursework.example', { ...source, platformCommit: 'b'.repeat(40) }).status, 503)
  assert.equal(releaseHealth('http://127.0.0.1:3058/api/health', { sourceDigest: source.sourceDigest }).body.commit, 'local')
})

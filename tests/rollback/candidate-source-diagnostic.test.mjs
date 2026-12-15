import test from 'node:test'
import assert from 'node:assert/strict'
import { compareCandidateUploads } from '../../scripts/release/rollback/candidate-source-diagnostic.mjs'

const config = { candidateId: 'dpl_example', teamId: 'team_example', candidateCommit: 'a'.repeat(40) }
const manifest = { commit: config.candidateCommit, digest: 'b'.repeat(64), files: [
  { path: 'package.json', sha1: 'c'.repeat(40), sha256: 'd'.repeat(64) },
  { path: 'package-lock.json', sha1: 'e'.repeat(40), sha256: 'f'.repeat(64) },
] }
const tree = manifest.files.map(file => ({ name: file.path, type: 'file', uid: file.sha1 }))
test('source comparison requests metadata only and reports reviewed file identifiers', async () => {
  let calls = 0
  const result = await compareCandidateUploads(config, manifest, { read: async (provider, path) => {
    calls++
    assert.equal(provider, 'vercel')
    assert.equal(path, '/v6/deployments/dpl_example/files?teamId=team_example')
    return [...tree, { name: '.env.private-canary', type: 'file', uid: 'private-canary' }]
  } })
  assert.equal(calls, 1); assert.equal(result.allExpectedUploadIdsMatch, true)
  assert.equal(result.matchedUploadIds, 2); assert.equal(result.unreviewedFileCount, 1)
  assert.ok(!JSON.stringify(result).includes('private-canary'))
})
test('missing and differing reviewed file IDs remain differences; a synthetic root is explicit', async () => {
  const wrapped = await compareCandidateUploads(config, manifest, { read: async () => [{ name: 'src', type: 'directory', children: tree }] })
  assert.equal(wrapped.wrapperRemoved, true); assert.equal(wrapped.allExpectedUploadIdsMatch, true)
  const result = await compareCandidateUploads(config, manifest, { read: async () => [{ ...tree[0], uid: 'f'.repeat(40) }] })
  assert.deepEqual(result.missing, ['package-lock.json'])
  assert.equal(result.different[0].path, 'package.json'); assert.equal(result.allExpectedUploadIdsMatch, false)
})
test('traversal, duplicate paths, unexpected IDs, source mismatch and denied reads fail closed', async () => {
  for (const bad of [[{ name: '..', type: 'file', uid: 'a'.repeat(40) }], [tree[0], tree[0]],
    [{ ...tree[0], uid: ['c'.repeat(40)] }], [{ name: 'x', type: 'symlink' }]]) {
    await assert.rejects(compareCandidateUploads(config, manifest, { read: async () => bad }))
  }
  let calls = 0
  await assert.rejects(compareCandidateUploads({ ...config, candidateCommit: 'b'.repeat(40) }, manifest,
    { read: async () => { calls++; return tree } }), /SOURCE_DIAGNOSTIC_CONFIG_INVALID/)
  assert.equal(calls, 0)
  await assert.rejects(compareCandidateUploads(config, manifest, { read: async () => { throw new Error('PROVIDER_READ_REJECTED') } }), /PROVIDER_READ_REJECTED/)
})

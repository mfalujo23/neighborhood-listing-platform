import test from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { mkdtemp, readFile, writeFile, rm, rmdir } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { compareBuildSources, prepareSourceDiagnostic, readSourceDiagnostic,
  sourceDiagnosticFilename } from '../../scripts/release/source-diagnostic.mjs'

const sha = value => createHash('sha256').update(value).digest('hex')
function manifest(entries) {
  const files = Object.entries(entries).sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0)
    .map(([path, content]) => ({ path, sha256: sha(content) }))
  return { digest: sha(JSON.stringify(files)), files }
}

test('reports exact changed and missing known hashes without exposing unknown paths or contents', () => {
  const expected = manifest({ 'package.json': 'old', 'src/known.ts': 'same', 'supabase/.gitignore': 'ignored' })
  const actual = manifest({ 'package.json': 'new', 'src/known.ts': 'same', 'config/private-unreviewed.txt': 'private content' })
  const report = compareBuildSources(actual, expected)
  assert.equal(report.diagnosticOnly, true)
  assert.equal(report.matchedFiles, 1)
  assert.deepEqual(report.changed, [{ path: 'package.json', expectedSha256: sha('old'), actualSha256: sha('new') }])
  assert.deepEqual(report.missing, [{ path: 'supabase/.gitignore', expectedSha256: sha('ignored') }])
  assert.equal(report.unreviewedFileCount, 1)
  assert.equal(report.actualDigest, actual.digest)
  assert.equal(report.expectedDigest, expected.digest)
  assert.doesNotMatch(JSON.stringify(report), /private-unreviewed|private content/)
})

test('rejects corrupt or ambiguous expectation metadata', () => {
  const good = manifest({ 'package.json': 'a', 'src/page.ts': 'b' })
  const badInputs = [null, { ...good, digest: '0'.repeat(64) },
    { ...good, files: [...good.files].reverse() },
    { ...good, files: [good.files[0], good.files[0]] },
    manifest({ '../secret': 'a' }), manifest({ 'config/bad\nname': 'a' })]
  for (const bad of badInputs) assert.throws(() => compareBuildSources(good, bad), /SOURCE_DIAGNOSTIC_INVALID/)
})

test('writes only verified manifest metadata, reads it, and removes its owned temporary file', async () => {
  const root = await mkdtemp(join(tmpdir(), 'source-diagnostic-test-'))
  try {
    const value = manifest({ 'package.json': 'a' })
    assert.equal(await readSourceDiagnostic(root, value), null)
    const cleanup = await prepareSourceDiagnostic(root, { ...value, unusedPrivateField: 'not for upload' })
    const saved = JSON.parse(await readFile(join(root, sourceDiagnosticFilename), 'utf8'))
    assert.deepEqual(saved, value)
    const report = await readSourceDiagnostic(root, value)
    assert.equal(report.matchedFiles, 1)
    assert.equal(report.unreviewedFileCount, 0)
    await cleanup()
    assert.equal(await readSourceDiagnostic(root, value), null)
  } finally { await rm(join(root, sourceDiagnosticFilename), { force: true }); await rmdir(root) }
})

test('does not replace or remove a pre-existing local file', async () => {
  const root = await mkdtemp(join(tmpdir(), 'source-diagnostic-existing-'))
  try {
    const filename = join(root, sourceDiagnosticFilename)
    await writeFile(filename, 'keep this file')
    await assert.rejects(prepareSourceDiagnostic(root, manifest({ 'package.json': 'a' })), { code: 'EEXIST' })
    assert.equal(await readFile(filename, 'utf8'), 'keep this file')
  } finally { await rm(join(root, sourceDiagnosticFilename), { force: true }); await rmdir(root) }
})

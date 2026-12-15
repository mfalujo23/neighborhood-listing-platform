import { createHash } from 'node:crypto'
import { readFile, writeFile, rm } from 'node:fs/promises'
import { resolve } from 'node:path'

export const sourceDiagnosticFilename = '.release-source-diagnostic.json'
const fail = () => { throw new Error('SOURCE_DIAGNOSTIC_INVALID') }

function checkedManifest(value) {
  if (!value || !/^[a-f0-9]{64}$/.test(value.digest ?? '') || !Array.isArray(value.files)
    || !value.files.length || value.files.length > 200) fail()
  const files = []
  let previous = ''
  for (const file of value.files) {
    const path = file?.path
    if (typeof path !== 'string' || path.length > 400 || /[\\\u0000-\u001f]/.test(path)
      || !path.split('/').every(part => part && part !== '.' && part !== '..')
      || path <= previous || !/^[a-f0-9]{64}$/.test(file.sha256 ?? '')) fail()
    files.push({ path, sha256: file.sha256 })
    previous = path
  }
  if (createHash('sha256').update(JSON.stringify(files)).digest('hex') !== value.digest) fail()
  return { digest: value.digest, files }
}

// The caller has already verified this CI artifact against the checkout.
// This temporary metadata is outside the runtime scan and never controls acceptance.
export async function prepareSourceDiagnostic(root, verifiedManifest) {
  const expected = checkedManifest(verifiedManifest)
  const filename = resolve(root, sourceDiagnosticFilename)
  await writeFile(filename, JSON.stringify(expected), { flag: 'wx', mode: 0o600 })
  return () => rm(filename, { force: true })
}

export function compareBuildSources(actualValue, expectedValue) {
  const actual = checkedManifest(actualValue)
  const expected = checkedManifest(expectedValue)
  const found = new Map(actual.files.map(file => [file.path, file.sha256]))
  const known = new Set(expected.files.map(file => file.path))
  const missing = [], changed = []
  let matchedFiles = 0
  for (const file of expected.files) {
    const observed = found.get(file.path)
    if (!observed) missing.push({ path: file.path, expectedSha256: file.sha256 })
    else if (observed !== file.sha256) changed.push({ path: file.path,
      expectedSha256: file.sha256, actualSha256: observed })
    else matchedFiles++
  }
  return { diagnosticOnly: true, expectedDigest: expected.digest, actualDigest: actual.digest,
    expectedFiles: expected.files.length, actualFiles: actual.files.length, matchedFiles,
    missing, changed, unreviewedFileCount: actual.files.filter(file => !known.has(file.path)).length }
}

export async function readSourceDiagnostic(root, actualManifest) {
  let content
  try { content = await readFile(resolve(root, sourceDiagnosticFilename), 'utf8') }
  catch (error) { if (error.code === 'ENOENT') return null; throw error }
  if (Buffer.byteLength(content) > 131072) fail()
  let expected
  try { expected = JSON.parse(content) } catch { fail() }
  return compareBuildSources(actualManifest, expected)
}

import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, mkdir, readFile, writeFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve, sep } from 'node:path'
import { pathToFileURL } from 'node:url'

async function fixture(check) {
  const parent = resolve(tmpdir())
  const directory = await mkdtemp(join(parent, 'release-source-contract-'))
  assert.ok(resolve(directory).startsWith(parent + sep))
  try {
    for (const path of ['src', 'scripts/release', 'config', 'data', 'fixtures', 'public', 'styles', 'supabase', '.github/workflows']) {
      await mkdir(join(directory, path), { recursive: true })
    }
    for (const name of ['package.json', 'package-lock.json', 'tsconfig.json', 'global.css']) await writeFile(join(directory, name), '{}\n')
    for (const name of ['source.mjs', 'source-diagnostic.mjs']) {
      await writeFile(join(directory, 'scripts/release', name), await readFile(new URL('../../scripts/release/' + name, import.meta.url)))
    }
    const actualConfig = JSON.parse(await readFile(new URL('../../vercel.json', import.meta.url), 'utf8'))
    assert.equal(actualConfig.installCommand, 'npm ci --ignore-scripts')
    assert.equal(actualConfig.name, 'neighborhood-listing-platform')
    assert.equal(actualConfig.version, 2)
    assert.equal(Object.hasOwn(actualConfig, 'ignoreCommand'), false)
    const { sourceManifest } = await import(pathToFileURL(join(directory, 'scripts/release/source.mjs')).href)
    const config = text => writeFile(join(directory, 'vercel.json'), text)
    await config(JSON.stringify(actualConfig, null, 2) + '\n')
    await check({ sourceManifest, config, directory, actualConfig })
  } finally {
    assert.ok(resolve(directory).startsWith(parent + sep))
    await rm(directory, { recursive: true, force: true })
  }
}

test('explicit Vercel metadata matches the hosted configuration and formatting does not change identity', () => fixture(async ({ sourceManifest, config, actualConfig }) => {
  const before = await sourceManifest()
  assert.equal(before.files.filter(file => file.path === 'vercel.json').length, 1)
  assert.equal(before.files.find(file => file.path === 'vercel.json').sha256,
    '264390e493f1d23b7587d7eedacf876b9d736536969c01953d3c4813a569b8ff')
  await config(JSON.stringify(Object.fromEntries(Object.entries(actualConfig).reverse())) + '\n')
  assert.equal((await sourceManifest()).digest, before.digest)
  const first = { ...actualConfig, headers: [{ source: '/sample', headers: [{ key: 'X-Demo', value: 'example' }] }] }
  const reordered = { headers: [{ headers: [{ value: 'example', key: 'X-Demo' }], source: '/sample' }], ...actualConfig }
  await config(JSON.stringify(first, null, 4) + '\r\n')
  const nested = await sourceManifest()
  await config(JSON.stringify(reordered))
  assert.equal((await sourceManifest()).digest, nested.digest)
}))

test('every config value, added key and array order remain part of source identity', () => fixture(async ({ sourceManifest, config, actualConfig }) => {
  const base = { ...actualConfig, env: { DEMO_SETTING: 'one' },
    headers: [{ source: '/one', headers: [] }, { source: '/two', headers: [] }] }
  await config(JSON.stringify(base))
  const before = await sourceManifest()
  const variants = [
    { ...base, installCommand: 'npm install' }, { ...base, env: { DEMO_SETTING: 'two' } },
    { ...base, cleanUrls: true }, { ...base, headers: base.headers.toReversed() },
    { ...base, name: 'different-project' }, { ...base, version: 1 },
    Object.fromEntries(Object.entries(base).filter(([key]) => key !== 'name')),
    Object.fromEntries(Object.entries(base).filter(([key]) => key !== 'version')),
    { ...base, ignoreCommand: 'exit 0' }, { ...base, ignoreCommand: 'exit 1' },
  ]
  for (const variant of variants) {
    await config(JSON.stringify(variant))
    const changed = await sourceManifest()
    assert.notEqual(changed.digest, before.digest)
    assert.notEqual(changed.files.find(file => file.path === 'vercel.json').sha256,
      before.files.find(file => file.path === 'vercel.json').sha256)
  }
}))

test('invalid JSON and non-object Vercel configurations stop verification without exposing contents', () => fixture(async ({ sourceManifest, config }) => {
  await config('{"env":"synthetic-private-example",')
  await assert.rejects(sourceManifest(), error => error.message === 'VERCEL_CONFIG_JSON_INVALID')
  for (const text of ['null', '[]', '"example"', '123', 'false']) {
    await config(text)
    await assert.rejects(sourceManifest(), error => error.message === 'VERCEL_CONFIG_OBJECT_REQUIRED')
  }
}))

test('other source inputs keep exact-byte hashes', () => fixture(async ({ sourceManifest, directory }) => {
  const before = await sourceManifest()
  await writeFile(join(directory, 'package.json'), '{ }\n')
  const changed = await sourceManifest()
  assert.notEqual(changed.digest, before.digest)
  assert.notEqual(changed.files.find(file => file.path === 'package.json').sha256,
    before.files.find(file => file.path === 'package.json').sha256)
}))

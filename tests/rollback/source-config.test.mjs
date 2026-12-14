import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, mkdir, readFile, writeFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve, sep } from 'node:path'
import { pathToFileURL } from 'node:url'

test('Vercel install configuration remains part of the source identity', async () => {
  const parent = resolve(tmpdir())
  const fixture = await mkdtemp(join(parent, 'release-source-contract-'))
  assert.ok(resolve(fixture).startsWith(parent + sep))
  try {
    for (const directory of ['src', 'scripts/release', 'config', 'data', 'fixtures', 'public', 'styles', 'supabase', '.github/workflows']) {
      await mkdir(join(fixture, directory), { recursive: true })
    }
    for (const name of ['package.json', 'package-lock.json', 'tsconfig.json', 'global.css']) await writeFile(join(fixture, name), '{}\n')
    const source = await readFile(new URL('../../scripts/release/source.mjs', import.meta.url))
    await writeFile(join(fixture, 'scripts/release/source.mjs'), source)
    const config = await readFile(new URL('../../vercel.json', import.meta.url))
    assert.equal(JSON.parse(config).installCommand, 'npm ci --ignore-scripts')
    assert.equal(Object.hasOwn(JSON.parse(config), 'ignoreCommand'), false)
    await writeFile(join(fixture, 'vercel.json'), config)
    const { sourceManifest } = await import(pathToFileURL(join(fixture, 'scripts/release/source.mjs')).href)
    const before = await sourceManifest()
    assert.equal(before.files.filter(file => file.path === 'vercel.json').length, 1)
    await writeFile(join(fixture, 'vercel.json'), JSON.stringify({ installCommand: 'npm install' }))
    const changed = await sourceManifest()
    assert.notEqual(changed.digest, before.digest)
    assert.notEqual(changed.files.find(file => file.path === 'vercel.json').sha256,
      before.files.find(file => file.path === 'vercel.json').sha256)
    await writeFile(join(fixture, 'vercel.json'), config)
    assert.equal((await sourceManifest()).digest, before.digest)
  } finally {
    assert.ok(resolve(fixture).startsWith(parent + sep))
    await rm(fixture, { recursive: true, force: true })
  }
})

import { createHash } from 'node:crypto'
import { readFile, readdir, mkdir, writeFile } from 'node:fs/promises'
import { resolve, relative } from 'node:path'
import { fileURLToPath } from 'node:url'
import { readSourceDiagnostic } from './source-diagnostic.mjs'

export const root = fileURLToPath(new URL('../..', import.meta.url))
const directories = ['src', 'scripts', 'config', 'data', 'fixtures', 'public', 'styles', 'supabase']
const rootFiles = ['package.json', 'package-lock.json', 'tsconfig.json', 'global.css']
function canonicalJson(value) {
  if (Array.isArray(value)) return value.map(canonicalJson)
  if (value !== null && typeof value === 'object') {
    return Object.fromEntries(Object.keys(value).sort().map(key => [key, canonicalJson(value[key])]))
  }
  return value
}
export async function sourceManifest() {
  const paths = []
  async function walk(directory) {
    for (const entry of await readdir(resolve(root, directory), { withFileTypes: true })) {
      const path = `${directory}/${entry.name}`
      if (['node_modules', '.git', '.next', '.cache'].includes(entry.name) || path === 'config/release-source.json') continue
      if (entry.isSymbolicLink()) throw new Error('SOURCE_SYMLINK_NOT_ALLOWED')
      if (entry.isDirectory()) await walk(path)
      else if (entry.isFile()) paths.push(path)
    }
  }
  for (const directory of directories) await walk(directory)
  paths.push(...rootFiles)
  // Include optional build/runtime configuration if it is later introduced.
  for (const entry of await readdir(root, { withFileTypes: true })) {
    if (entry.isFile() && /^(?:next\.config\..+|.+\.config\.(?:js|mjs|cjs|ts|json)|(?:middleware|proxy)\.(?:js|ts)|vercel\.(?:json|ts|toml)|now\.json)$/.test(entry.name)) paths.push(entry.name)
  }
  const files = await Promise.all(paths.sort().map(async path => {
    let content = await readFile(resolve(root, path))
    if (path === 'vercel.json') {
      let config
      try { config = JSON.parse(content.toString('utf8')) }
      catch { throw new Error('VERCEL_CONFIG_JSON_INVALID') }
      if (config === null || typeof config !== 'object' || Array.isArray(config)) throw new Error('VERCEL_CONFIG_OBJECT_REQUIRED')
      content = Buffer.from(JSON.stringify(canonicalJson(config)))
    }
    return { path, sha256: createHash('sha256').update(content).digest('hex') }
  }))
  const workflows = []
  for (const entry of await readdir(resolve(root, '.github/workflows'), { withFileTypes: true })) {
    if (!entry.isFile()) continue
    const path = '.github/workflows/' + entry.name
    workflows.push({ path, sha256: createHash('sha256').update(await readFile(resolve(root, path))).digest('hex') })
  }
  return { digest: createHash('sha256').update(JSON.stringify(files)).digest('hex'), files, workflows: workflows.sort((a, b) => a.path.localeCompare(b.path)) }
}
if (process.argv[1] && relative(root, resolve(process.argv[1])).replaceAll('\\', '/') === 'scripts/release/source.mjs') {
  const manifest = await sourceManifest()
  await mkdir(resolve(root, 'config'), { recursive: true })
  await writeFile(resolve(root, 'config/release-source.json'), JSON.stringify(manifest, null, 2) + '\n')
  console.log('Release source digest: ' + manifest.digest)
  const diagnostic = await readSourceDiagnostic(root, manifest)
  if (diagnostic) {
    const { changed, missing, ...summary } = diagnostic
    console.log('Release source comparison: ' + JSON.stringify({ ...summary, changedFiles: changed.length, missingFiles: missing.length }))
    for (const file of changed) console.log('Release source changed: ' + JSON.stringify(file))
    for (const file of missing) console.log('Release source missing: ' + JSON.stringify(file))
  }
}

import { createHash } from 'node:crypto'
import { readFile, readdir, mkdir, writeFile } from 'node:fs/promises'
import { resolve, relative } from 'node:path'
import { fileURLToPath } from 'node:url'

export const root = fileURLToPath(new URL('../..', import.meta.url))
const directories = ['src', 'scripts', 'config', 'data', 'fixtures', 'public', 'styles', 'supabase']
const rootFiles = ['package.json', 'package-lock.json', 'tsconfig.json', 'global.css']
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
  const files = await Promise.all(paths.sort().map(async path => ({ path, sha256: createHash('sha256').update(await readFile(resolve(root, path))).digest('hex') })))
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
  const total = Math.ceil(manifest.files.length / 16)
  for (let offset = 0; offset < manifest.files.length; offset += 16) {
    const files = manifest.files.slice(offset, offset + 16)
    console.log('Release source inputs chunk: ' + JSON.stringify({ part: offset / 16 + 1, total, count: files.length, files }))
  }
  try {
    const config = JSON.parse(await readFile(resolve(root, 'vercel.json'), 'utf8'))
    const canonical = value => Array.isArray(value) ? value.map(canonical)
      : value !== null && typeof value === 'object'
        ? Object.fromEntries(Object.keys(value).sort().map(key => [key, canonical(value[key])])) : value
    console.log('Release Vercel config metadata: ' + JSON.stringify({
      topLevelKeys: Object.keys(config).sort(),
      canonicalSha256: createHash('sha256').update(JSON.stringify(canonical(config))).digest('hex'),
      installCommandMatches: config.installCommand === 'npm ci --ignore-scripts',
    }))
  } catch {
    console.log('Release Vercel config metadata: ' + JSON.stringify({ available: false }))
  }
}

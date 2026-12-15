import { spawn } from 'node:child_process'
import { access, mkdir, readFile, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { setTimeout as pause } from 'node:timers/promises'
import { createServer } from 'node:net'
import assert from 'node:assert/strict'
import { root, sourceManifest } from './source.mjs'

const out = resolve(root, 'artifacts/release-gates')
const app = 'http://127.0.0.1:3058'
const fixture = 'http://127.0.0.1:54339'
const demonstrate = process.argv.includes('--demonstrate-failures')
for (const name of ['.env', '.env.local', '.env.production', '.env.production.local', '.env.development', '.env.development.local']) {
  try { await access(resolve(root, name)); throw new Error('LOCAL_ENV_FILE_PRESENT') }
  catch (error) { if (error.code !== 'ENOENT') throw error }
}
const manifest = await sourceManifest()
const built = JSON.parse(await readFile(resolve(root, 'config/release-source.json'), 'utf8'))
assert.equal(built.digest, manifest.digest, 'Source changed after the build manifest was prepared; rebuild before checking.')
await mkdir(out, { recursive: true })
await writeFile(resolve(out, 'source-manifest.json'), JSON.stringify(manifest, null, 2) + '\n')
const env = { ...process.env, NEXT_TELEMETRY_DISABLED: '1', ENABLE_OUTBOUND_SMS: 'false' }
for (const key of Object.keys(env)) if (/^(SUPABASE_|NEXT_PUBLIC_SUPABASE_|TWILIO_|VAPI_|GEMINI_|GOOGLE_AI_|UPSTASH_|REDIS_|DATABASE_|KV_|VERCEL_|RELEASE_|PUBLIC_CALLBACK_URL$)/.test(key)) delete env[key]
env.RELEASE_TEST_DATE = new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10)
const processes = []
const results = []
function start(name, args, extra = {}) {
  const child = spawn(process.execPath, args, { cwd: root, env: { ...env, ...extra }, windowsHide: true,
    detached: process.platform !== 'win32', stdio: ['ignore', 'pipe', 'pipe'] })
  const entry = { name, child, log: '', completion: null }
  entry.completion = new Promise((accept, reject) => {
    child.once('error', reject)
    child.once('exit', (code, signal) => accept({ code, signal }))
  })
  child.stdout.on('data', bytes => { entry.log += bytes.toString() })
  child.stderr.on('data', bytes => { entry.log += bytes.toString() })
  processes.push(entry)
  return entry
}
async function stop(entry) {
  if (entry.child.exitCode !== null || entry.child.signalCode !== null) return
  if (!Number.isInteger(entry.child.pid) || entry.child.pid <= 0) throw new Error('OWNED_PROCESS_ID_REQUIRED')
  if (process.platform === 'win32') {
    await new Promise(accept => {
      const killer = spawn('taskkill.exe', ['/PID', String(entry.child.pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore' })
      killer.once('error', accept); killer.once('exit', accept)
    })
  } else {
    try { process.kill(-entry.child.pid, 'SIGTERM') } catch (error) { if (error.code !== 'ESRCH') throw error }
  }
  await Promise.race([entry.completion, pause(5000)])
}
async function freePorts() {
  for (const port of [3058, 54339]) await new Promise((accept, reject) => {
    const probe = createServer()
    probe.once('error', () => reject(new Error('RELEASE_TEST_PORT_IN_USE')))
    probe.listen(port, '127.0.0.1', () => probe.close(accept))
  })
}
async function ready(url, processEntry) {
  for (let i = 0; i < 120; i++) {
    if (processEntry.child.exitCode !== null || processEntry.child.signalCode !== null) throw new Error('RELEASE_TEST_PROCESS_EXITED')
    try { if ((await fetch(url, { redirect: 'error', signal: AbortSignal.timeout(1500) })).status === 200) return }
    catch { /* Bounded startup wait for this run's local processes. */ }
    await pause(250)
  }
  throw new Error('RELEASE_TEST_STARTUP_FAILED')
}
async function servers(dropBooking = false) {
  await freePorts()
  const db = start(dropBooking ? 'negative-fixture' : 'fixture', ['scripts/midterm-local-preview.mjs'], {
    MIDTERM_FIXTURE_PORT: '54339', RELEASE_FIXTURE_AUDIT: 'true', RELEASE_FIXTURE_DROP_BOOKING: String(dropBooking),
  })
  await ready(fixture + '/_fixture', db)
  const next = start(dropBooking ? 'negative-next' : 'next', ['node_modules/next/dist/bin/next', 'start', '--hostname', '127.0.0.1', '--port', '3058'], {
    NODE_ENV: 'production', SUPABASE_URL: fixture, SUPABASE_PUBLISHABLE_KEY: 'synthetic-midterm-public-key',
  })
  await ready(app + '/api/health', next)
  return [db, next]
}
async function command(name, args, expectedCode = 0, expectedError) {
  console.log('Running ' + name)
  const entry = start(name, args)
  let timer
  const result = await Promise.race([entry.completion, new Promise((_, reject) => { timer = setTimeout(() => reject(new Error('RELEASE_COMMAND_TIMEOUT')), 300000) })]).finally(() => clearTimeout(timer))
  await writeFile(resolve(out, name + '.log'), entry.log)
  if (result.code !== expectedCode) throw new Error(`${name}: expected exit ${expectedCode}, received ${result.code}; inspect ${name}.log`)
  if (expectedError && !entry.log.includes(expectedError)) throw new Error(`${name}: required blocking error was not observed.`)
  results.push({ command: ['node', ...args].join(' '), expectedExit: expectedCode, actualExit: result.code, ...(expectedError ? { blockingError: expectedError } : {}) })
  console.log(`${name}: exit ${result.code} verified`)
}
let running = []
let passed = false
try {
  running = await servers()
  await command('core-flow', ['scripts/release/core-flow.mjs', '--base', app, '--fixture', fixture, '--out', 'artifacts/release-gates/core-flow'])
  await command('accessibility', ['scripts/release/accessibility.mjs', '--base', app, '--out', 'artifacts/release-gates/accessibility'])
  const smokeArgs = ['scripts/release/smoke.mjs', '--base', app, '--commit', 'local', '--source-digest', manifest.digest]
  await command('smoke', [...smokeArgs, '--out', 'artifacts/release-gates/smoke.json'])
  if (demonstrate) {
    await command('negative-accessibility', ['scripts/release/accessibility.mjs', '--base', app, '--out', 'artifacts/release-gates/negative-accessibility', '--controlled-label-failure'], 1, 'A11Y_GATE_FAILED')
    const negative = JSON.parse(await readFile(resolve(out, 'negative-accessibility/summary.json'), 'utf8'))
    assert.ok(negative.checks.some(check => check.axeCriticalViolations > 0 && check.axeViolations.some(rule => rule.id === 'label')), 'The negative check must detect a real missing label.')
    await command('negative-smoke', ['scripts/release/smoke.mjs', '--base', app, '--commit', 'local', '--source-digest', '0'.repeat(64), '--out', 'artifacts/release-gates/negative-smoke.json'], 1, 'SMOKE_FAILED')
    for (const entry of running.toReversed()) await stop(entry)
    running = await servers(true)
    await command('negative-core-flow', ['scripts/release/core-flow.mjs', '--base', app, '--fixture', fixture, '--out', 'artifacts/release-gates/negative-core-flow'], 1, 'BOOKING_PERSISTENCE_FAILED')
  }
  assert.equal((await sourceManifest()).digest, manifest.digest, 'The verification must not change source files.')
  passed = true
} finally {
  for (const entry of processes.toReversed()) await stop(entry)
  for (const entry of processes) await writeFile(resolve(out, entry.name + '.log'), entry.log)
  await writeFile(resolve(out, 'summary.json'), JSON.stringify({ passed, checkedAt: new Date().toISOString(), sourceDigest: manifest.digest,
    localOnly: true, hostedDeploymentVerified: false, rollbackPerformed: false, failureDemonstrationsRequested: demonstrate, results }, null, 2) + '\n')
}

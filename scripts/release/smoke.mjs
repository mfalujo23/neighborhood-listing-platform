import { writeFile, mkdir } from 'node:fs/promises'
import { resolve, dirname } from 'node:path'
import { pathToFileURL } from 'node:url'

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
export function validateTarget(base, commit, digest) {
  const target = new URL(base)
  const local = target.protocol === 'http:' && ['127.0.0.1', 'localhost'].includes(target.hostname)
  if ((!local && target.protocol !== 'https:') || target.pathname !== '/' || target.search || target.hash || target.username || target.password) throw new Error('SMOKE_ORIGIN_INVALID')
  if (!/^[0-9a-f]{64}$/i.test(digest ?? '')) throw new Error('SMOKE_SOURCE_DIGEST_REQUIRED')
  if (!/^[0-9a-f]{40}$/i.test(commit ?? '') && !(local && commit === 'local')) throw new Error('SMOKE_COMMIT_REQUIRED')
  return { target, local }
}
export async function smoke({ base, commit, digest, fetchImpl = fetch }) {
  const { target, local } = validateTarget(base, commit, digest)
  const checks = []
  for (const path of ['/api/health', '/api/listings', '/api/services']) {
    try {
      const response = await fetchImpl(new URL(path, target), { cache: 'no-store', redirect: 'error', signal: AbortSignal.timeout(10000) })
      if (response.status !== 200) { checks.push({ path, passed: false, status: response.status, reason: 'HTTP_STATUS' }); continue }
      if (!response.headers.get('content-type')?.includes('application/json')) { checks.push({ path, passed: false, status: 200, reason: 'CONTENT_TYPE' }); continue }
      const body = await response.json()
      let valid
      if (path === '/api/health') valid = body?.status === 'ok' && body.level === 'liveness' && body.commit === commit && body.sourceDigest === digest
      else if (path === '/api/listings') valid = Array.isArray(body?.data) && body.data.length > 0 && body.data.every(row => uuid.test(row.id) && row.approved === true && typeof row.street === 'string' && typeof row.city === 'string' && Number.isFinite(row.price) && row.price >= 0)
      else valid = Array.isArray(body?.data) && body.data.length > 0 && body.data.every(row => uuid.test(row.id) && typeof row.title === 'string' && row.title.length > 0 && Number.isFinite(row.hourly_rate) && row.hourly_rate >= 0 && Object.keys(row).sort().join(',') === 'coverage_radius_miles,duration_minutes,hourly_rate,id,title')
      checks.push({ path, passed: valid === true, status: 200, ...(valid ? {} : { reason: path === '/api/health' ? 'SOURCE_VERSION_MISMATCH' : 'RESPONSE_CONTRACT' }) })
    } catch { checks.push({ path, passed: false, status: 0, reason: 'REQUEST_OR_JSON_FAILED' }) }
  }
  return { passed: checks.every(check => check.passed), scope: local ? 'local production server' : 'hosted read-only HTTP', commit, sourceDigest: digest, checks }
}
if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const option = name => process.argv[process.argv.indexOf(name) + 1]
  try {
    for (const required of ['--base', '--commit', '--source-digest', '--out']) if (!process.argv.includes(required)) throw new Error('SMOKE_ARGUMENT_REQUIRED')
    const result = await smoke({ base: option('--base'), commit: option('--commit'), digest: option('--source-digest') })
    const output = resolve(option('--out'))
    await mkdir(dirname(output), { recursive: true })
    await writeFile(output, JSON.stringify(result, null, 2) + '\n')
    console.log(JSON.stringify(result))
    if (!result.passed) { console.error('SMOKE_FAILED'); process.exitCode = 1 }
  } catch (error) { console.error(error.message); process.exitCode = 1 }
}

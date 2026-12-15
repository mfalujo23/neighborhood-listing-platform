import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { isAbsolute, resolve } from 'node:path'
import { readFile } from 'node:fs/promises'
const execute = promisify(execFile)
const safe = /^[A-Za-z0-9][A-Za-z0-9_-]{2,99}$/
const teamScope = /^team_[A-Za-z0-9_-]{3,95}$/

/** Commands use argument arrays. run is injected; importing this module executes nothing. */
export function createVercelCommands({ scope, projectName }, run) {
  if (!teamScope.test(scope ?? '') || !safe.test(projectName ?? '') || typeof run !== 'function') throw new Error('CLI_CONTEXT_INVALID')
  const flags = ['--scope', scope, '--non-interactive', '--no-color', '--timeout', '30s']
  const change = operation => async id => {
    if (!safe.test(id ?? '')) throw new Error('DEPLOYMENT_ID_INVALID')
    return run([operation, id, ...flags])
  }
  const status = operation => () => run([operation, 'status', projectName, ...flags])
  return { promote: change('promote'), promotionStatus: status('promote'), rollback: change('rollback'), rollbackStatus: status('rollback') }
}

export function stageArguments({ scope, localConfig, commit, drillOrigin }) {
  if (!teamScope.test(scope ?? '') || !isAbsolute(localConfig ?? '') || !/^[a-f0-9]{40}$/.test(commit ?? '')) throw new Error('STAGE_CONTEXT_INVALID')
  if (drillOrigin && !/^https:\/\/[a-z0-9.-]+$/.test(drillOrigin)) throw new Error('DRILL_ORIGIN_INVALID')
  return ['deploy', '--prod', '--skip-domain', '--yes', '--non-interactive', '--json', '--no-color', '--scope', scope,
    '--local-config', localConfig, '--meta', 'githubCommitSha=' + commit,
    '--env', 'RELEASE_COMMIT_SHA=' + commit,
    // An empty value explicitly removes a stale drill value from ordinary deployments.
    '--env', 'RELEASE_ROLLBACK_DRILL_ORIGIN=' + (drillOrigin ?? '')]
}

// Pinned CLI 65.4.0 wraps deployment JSON when --non-interactive is selected.
export function parseStagedOutput(stdout) {
  let value
  try { value = JSON.parse(stdout) } catch { throw new Error('STAGED_CLI_RESPONSE_INVALID') }
  const deployment = value?.deployment
  if (value?.status !== 'ok' || !deployment || typeof deployment.id !== 'string' || !safe.test(deployment.id)
    || deployment.readyState !== 'READY' || deployment.target !== 'production'
    || deployment.error || deployment.aliasError
    || typeof deployment.url !== 'string'
    || !/^https:\/\/[a-z0-9][a-z0-9-]*\.vercel\.app$/.test(deployment.url)) throw new Error('STAGED_CLI_RESPONSE_INVALID')
  // The API observer separately verifies project, team, source and unassigned domains.
  return { url: deployment.url }
}

const diagnosticReasons = new Set(['api_error', 'permission_denied', 'scope_not_accessible', 'login_required',
  'not_linked', 'project_not_found', 'project_settings_required', 'invalid_arguments', 'missing_arguments',
  'missing_scope', 'conflict', 'network_error', 'rate_limited', 'deploy_failed', 'deployment_canceled',
  'checks_failed', 'verification_failed', 'invalid_configuration', 'plan_limit', 'plan_upgrade_required'])
export function commandFailureDiagnostic(operation, error) {
  let payload
  let stdoutPayload
  try { stdoutPayload = JSON.parse(error?.stdout ?? '') } catch { /* Output is never returned verbatim. */ }
  payload = stdoutPayload
  if (!payload || typeof payload !== 'object') {
    try { payload = JSON.parse(error?.stderr ?? '') } catch { /* Only fixed fields are used. */ }
  }
  const result = { operation, exitCode: Number.isInteger(error?.code) ? error.code : null,
    killed: error?.killed === true,
    stdoutFormat: stdoutPayload && typeof stdoutPayload === 'object' ? 'json' : 'other' }
  if (['ok', 'error', 'action_required'].includes(payload?.status)) result.cliStatus = payload.status
  if (diagnosticReasons.has(payload?.reason)) result.cliReason = payload.reason
  if ([400, 401, 403, 404, 409, 422, 429, 500, 502, 503, 504].includes(payload?.error?.status)) result.apiStatus = payload.error.status
  if (['ENOENT', 'EACCES', 'ENOTFOUND', 'ECONNRESET', 'ETIMEDOUT', 'ERR_MODULE_NOT_FOUND', 'MODULE_NOT_FOUND', 'ERR_DLOPEN_FAILED', 'ERR_CHILD_PROCESS_STDIO_MAXBUFFER'].includes(error?.code)) result.processError = error.code
  const stderr = typeof error?.stderr === 'string' ? error.stderr.slice(0, 16384) : ''
  const markers = [
    ['MODULE_MISSING', /\b(?:ERR_MODULE_NOT_FOUND|MODULE_NOT_FOUND)\b|Cannot find (?:module|package)/i],
    ['NATIVE_LOADER', /\bERR_DLOPEN_FAILED\b|GLIBC_[\d.]+.*not found|Exec format error|error while loading shared libraries/i],
    ['UNKNOWN_OPTION', /unknown or unexpected option|unknown (?:option|argument)|ARG_UNKNOWN_OPTION/i],
    ['TOKEN_INVALID', /token (?:is )?(?:invalid|not valid|expired)|invalid (?:access |authentication )?token/i],
    ['LOGIN_REQUIRED', /no existing credentials|please (?:log in|login)|authentication required|not logged in/i],
    ['FORBIDDEN_SCOPE', /forbidden|insufficient (?:scope|permission)|not authorized|permission denied/i],
    ['PROJECT_SETTINGS_REQUIRED', /project settings|not linked|no project (?:found|linked)|project (?:was )?not found/i],
    ['NETWORK_FAILURE', /\b(?:ENOTFOUND|ECONNRESET|ETIMEDOUT)\b|fetch failed|network error/i],
  ].filter(([, pattern]) => pattern.test(stderr)).map(([name]) => name)
  if (markers.length) result.stderrMarkers = markers
  return result
}

export async function verifyCliStartup({ packageRoot, env, executeProcess = execute, report = value => console.log('Release CLI: ' + JSON.stringify(value)) }) {
  if (!isAbsolute(packageRoot ?? '') || !env || typeof env !== 'object') throw new Error('CLI_PREFLIGHT_CONTEXT_INVALID')
  let pkg
  try { pkg = JSON.parse(await readFile(resolve(packageRoot, 'package.json'), 'utf8')) } catch { throw new Error('CLI_PACKAGE_NOT_READABLE') }
  if (pkg.name !== 'vercel' || pkg.version !== '65.4.0' || !['dist/vc.js', './dist/vc.js'].includes(pkg.bin?.vercel)) throw new Error('CLI_PACKAGE_MISMATCH')
  const childEnv = { ...env, VERCEL_CLI_USE_NATIVE_BINARY: '0', VERCEL_TELEMETRY_DISABLED: '1' }
  for (const key of ['VERCEL_TOKEN', 'GITHUB_TOKEN', 'GH_TOKEN', 'GH_READ_TOKEN', 'ACTIONS_ID_TOKEN_REQUEST_TOKEN', 'ACTIONS_ID_TOKEN_REQUEST_URL']) delete childEnv[key]
  let result
  try {
    result = await executeProcess(process.execPath, [resolve(packageRoot, 'dist/vc.js'), '--version'],
      { cwd: packageRoot, env: childEnv, shell: false, windowsHide: true, timeout: 20000, maxBuffer: 65536 })
  } catch (error) {
    report(commandFailureDiagnostic('version', error))
    throw new Error('CLI_STARTUP_FAILED')
  }
  if (result.stdout.trim() !== '65.4.0') throw new Error('CLI_VERSION_MISMATCH')
  return { passed: true, version: '65.4.0', entry: 'dist/vc.js', runtime: 'javascript', authenticated: false }
}

/**
 * Optional future CI transport. It is never called by the local tests.
 * A reviewed, pinned CLI JS entrypoint and authorized CLI authentication are required.
 * The proposed CI uses a separately approved OIDC policy/action; no token is loaded here.
 */
export function createExecRunner({ cliEntrypoint, cwd, env, enabled = false,
  executeProcess = execute, report = value => console.log('Release CLI: ' + JSON.stringify(value)) }) {
  if (!enabled || !isAbsolute(cliEntrypoint ?? '') || !isAbsolute(cwd ?? '')
    || !env || typeof env !== 'object') throw new Error('LIVE_TRANSPORT_NOT_ENABLED')
  return async args => {
    if (!Array.isArray(args) || !['deploy', 'promote', 'rollback'].includes(args[0])) throw new Error('COMMAND_NOT_ALLOWED')
    let result
    try {
      result = await executeProcess(process.execPath, [cliEntrypoint, ...args],
        { cwd, env: { ...env, VERCEL_CLI_USE_NATIVE_BINARY: '0', APP_PRINCIPAL_ENABLED: '1' }, shell: false, windowsHide: true, timeout: args[0] === 'deploy' ? 600000 : 40000, maxBuffer: 1024 * 1024 })
    } catch (error) {
      // Do not propagate CLI output or argv: either can contain credentials.
      report(commandFailureDiagnostic(args[0], error))
      throw new Error('VERCEL_COMMAND_OUTCOME_UNCERTAIN')
    }
    if (args[0] === 'deploy') return parseStagedOutput(result.stdout)
    return { returned: true }
  }
}

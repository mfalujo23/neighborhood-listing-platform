import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { isAbsolute } from 'node:path'
const execute = promisify(execFile)
const safe = /^[A-Za-z0-9][A-Za-z0-9_-]{2,99}$/

/** Commands use argument arrays. run is injected; importing this module executes nothing. */
export function createVercelCommands({ scope, projectName }, run) {
  if (!safe.test(scope ?? '') || !safe.test(projectName ?? '') || typeof run !== 'function') throw new Error('CLI_CONTEXT_INVALID')
  const flags = ['--scope', scope, '--non-interactive', '--no-color', '--timeout', '30s']
  const change = operation => async id => {
    if (!safe.test(id ?? '')) throw new Error('DEPLOYMENT_ID_INVALID')
    return run([operation, id, ...flags])
  }
  const status = operation => () => run([operation, 'status', projectName, ...flags])
  return { promote: change('promote'), promotionStatus: status('promote'), rollback: change('rollback'), rollbackStatus: status('rollback') }
}

export function stageArguments({ scope, localConfig, commit, drillOrigin }) {
  if (!safe.test(scope ?? '') || !isAbsolute(localConfig ?? '') || !/^[a-f0-9]{40}$/.test(commit ?? '')) throw new Error('STAGE_CONTEXT_INVALID')
  if (drillOrigin && !/^https:\/\/[a-z0-9.-]+$/.test(drillOrigin)) throw new Error('DRILL_ORIGIN_INVALID')
  return ['deploy', '--prod', '--skip-domain', '--yes', '--non-interactive', '--no-color', '--scope', scope,
    '--local-config', localConfig, '--meta', 'githubCommitSha=' + commit,
    '--env', 'RELEASE_COMMIT_SHA=' + commit,
    // An empty value explicitly removes a stale drill value from ordinary deployments.
    '--env', 'RELEASE_ROLLBACK_DRILL_ORIGIN=' + (drillOrigin ?? '')]
}

/**
 * Optional future CI transport. It is never called by the local tests.
 * A reviewed, pinned CLI JS entrypoint and authorized CLI authentication are required.
 * The proposed CI uses a separately approved OIDC policy/action; no token is loaded here.
 */
export function createExecRunner({ cliEntrypoint, cwd, env, enabled = false }) {
  if (!enabled || !isAbsolute(cliEntrypoint ?? '') || !isAbsolute(cwd ?? '')
    || !env || typeof env !== 'object') throw new Error('LIVE_TRANSPORT_NOT_ENABLED')
  return async args => {
    if (!Array.isArray(args) || !['deploy', 'promote', 'rollback'].includes(args[0])) throw new Error('COMMAND_NOT_ALLOWED')
    try {
      const result = await execute(process.execPath, [cliEntrypoint, ...args],
        { cwd, env, shell: false, windowsHide: true, timeout: args[0] === 'deploy' ? 600000 : 40000, maxBuffer: 1024 * 1024 })
      if (args[0] === 'deploy') {
        const url = result.stdout.trim()
        if (!/^https:\/\/[a-z0-9][a-z0-9-]*\.vercel\.app$/.test(url)) throw new Error('STAGED_URL_INVALID')
        return { url }
      }
      return { returned: true }
    } catch {
      // Do not propagate CLI output or argv: either can contain credentials.
      throw new Error('VERCEL_COMMAND_OUTCOME_UNCERTAIN')
    }
  }
}

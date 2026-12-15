import { execFile } from 'node:child_process'
import { promisify, stripVTControlCharacters } from 'node:util'
import { isAbsolute, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { createJsonReader } from './vercel-observer.mjs'
import { commandFailureDiagnostic } from './vercel-cli.mjs'
import { compareCandidateUploads, sourceTreeFailureDetails } from './candidate-source-diagnostic.mjs'

const execute = promisify(execFile)
const text = value => Buffer.isBuffer(value) ? value.toString('utf8') : typeof value === 'string' ? value : ''
const insist = (condition, code) => { if (!condition) throw new Error(code) }

export function sanitizedCliError(error, env) {
  const stdout = text(error?.stdout); const stderr = text(error?.stderr)
  let output = stripVTControlCharacters(stderr + '\n' + stdout)
  const secrets = Object.entries(env).filter(([key, value]) => /TOKEN|SECRET|PASSWORD|PRIVATE|CREDENTIAL|AUTH|KEY/i.test(key)
    && typeof value === 'string' && value.length > 0).map(([, value]) => value).sort((a, b) => b.length - a.length)
  for (const value of secrets) {
    for (const variant of new Set([value, encodeURIComponent(value), JSON.stringify(value).slice(1, -1)])) output = output.replaceAll(variant, '[redacted]')
  }
  output = output
    .replace(/(?:Bearer|Basic)\s+[^\s"'<>]+/gi, '[authorization]')
    .replace(/\b[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\b/g, '[redacted]')
    .replace(/\b(?:vcp_|github_pat_|gh[pousr]_|sb_secret_|sk-)[A-Za-z0-9_-]+/g, '[redacted]')
    .replace(/(["']?(?:token|secret|password|api[-_ ]?key|authorization)["']?\s*[=:]\s*)(?:"[^"\r\n]*"|'[^'\r\n]*'|[^\s,;]+)/gi, '$1[redacted]')
    .replace(/--(?:token|password|secret|api-key)\s+[^\s]+/gi, '[credential argument]')
    .replace(/https?:\/\/[^\s"'<>]+/gi, '[url]')
    .replace(/(["'])(?:[A-Za-z]:[\\/]|\/)[^"'\r\n]*\1/g, '[path]')
    .replace(/\b[A-Za-z]:[\\/][^\s"'<>]+/g, '[path]')
    .replace(/(?:\/[A-Za-z0-9._~@-]+)+\/?/g, '[path]')
    .replace(/\b(?:[A-Za-z0-9_.-]+\/)+[A-Za-z0-9_./-]+/g, '[path]')
    .replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, '[email]')
    .replace(/[A-Za-z0-9_+=-]{24,}/g, '[value]')
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '')
  const lines = output.split(/\r?\n/).filter(line => /\berror\b|\bfailed\b|\bfatal\b|\binvalid\b|\bunable\b|\bcannot\b|\bcould not\b|\brequired\b|\bnot (?:found|defined|allowed|supported)\b|"message"\s*:/i.test(line))
    .filter(line => !/^\s*at\s/.test(line)).slice(0, 6).map(line => line.trim().slice(0, 300))
  return { ...commandFailureDiagnostic('inspect', { ...error, stdout, stderr }),
    stdoutType: Buffer.isBuffer(error?.stdout) ? 'buffer' : typeof error?.stdout,
    stderrType: Buffer.isBuffer(error?.stderr) ? 'buffer' : typeof error?.stderr,
    stdoutBytes: Buffer.byteLength(stdout), stderrBytes: Buffer.byteLength(stderr), errorLines: lines }
}

export function diagnosticConfig(env) {
  insist(env.CIS3610_RELEASE_ENABLED === 'true' && env.CIS3610_RELEASE_MODE === 'cli-diagnostic'
    && env.GITHUB_ACTIONS === 'true' && env.GITHUB_REPOSITORY === 'mfalujo23/neighborhood-listing-platform'
    && env.GITHUB_REF === 'refs/heads/fix/release-verification' && env.GITHUB_WORKFLOW === 'Production release'
    && env.GITHUB_WORKFLOW_REF === 'mfalujo23/neighborhood-listing-platform/.github/workflows/gated-release.yml@refs/heads/fix/release-verification', 'READ_ONLY_DIAGNOSTIC_NOT_ENABLED')
  insist(env.VERCEL_PROJECT_ID === 'prj_OFSQCQVOcHmNAglmklCMsBjWxzdh'
    && env.VERCEL_ORG_ID === 'team_W2dezAF82VIlwiKARatvn4UE' && env.VERCEL_SCOPE === env.VERCEL_ORG_ID
    && /^dpl_[A-Za-z0-9_-]{5,95}$/.test(env.CIS3610_PREVIOUS_DEPLOYMENT ?? '')
    && /^[a-f0-9]{40}$/.test(env.CIS3610_PREVIOUS_COMMIT ?? '') && isAbsolute(env.RUNNER_TEMP ?? ''), 'READ_ONLY_DIAGNOSTIC_CONFIG_INVALID')
  insist(!env.CIS3610_DIAGNOSTIC_DEPLOYMENT || /^dpl_[A-Za-z0-9_-]{5,95}$/.test(env.CIS3610_DIAGNOSTIC_DEPLOYMENT), 'READ_ONLY_DIAGNOSTIC_CONFIG_INVALID')
  return { projectId: env.VERCEL_PROJECT_ID, teamId: env.VERCEL_ORG_ID, scope: env.VERCEL_SCOPE,
    candidateId: env.CIS3610_DIAGNOSTIC_DEPLOYMENT || null,
    deploymentId: env.CIS3610_PREVIOUS_DEPLOYMENT, commit: env.CIS3610_PREVIOUS_COMMIT,
    cliEntrypoint: resolve(env.RUNNER_TEMP, 'vercel-cli/node_modules/vercel/dist/vc.js') }
}

export async function inspectProduction(config, env, { read, executeProcess = execute }) {
  const query = '?teamId=' + encodeURIComponent(config.teamId)
  const aliasPath = '/v4/aliases/neighborhood-listing-platform-sable.vercel.app' + query + '&projectId=' + encodeURIComponent(config.projectId)
  const alias = await read('vercel', aliasPath)
  insist(alias?.alias === 'neighborhood-listing-platform-sable.vercel.app' && alias.projectId === config.projectId
    && alias.deploymentId === config.deploymentId && !alias.redirect && !alias.deletedAt, 'READ_ONLY_BASELINE_CHANGED')
  const deployment = await read('vercel', '/v13/deployments/' + encodeURIComponent(config.deploymentId) + query + '&withGitRepoInfo=true')
  insist(deployment?.id === config.deploymentId && deployment.projectId === config.projectId && deployment.ownerId === config.teamId
    && deployment.readyState === 'READY' && (deployment.gitSource?.sha ?? deployment.meta?.githubCommitSha) === config.commit
    && (!deployment.gitSource?.sha || !deployment.meta?.githubCommitSha || deployment.gitSource.sha === deployment.meta.githubCommitSha), 'READ_ONLY_DEPLOYMENT_MISMATCH')
  const childEnv = { ...env, VERCEL_CLI_USE_NATIVE_BINARY: '0', VERCEL_TELEMETRY_DISABLED: '1', APP_PRINCIPAL_ENABLED: '1' }
  for (const key of ['GH_READ_TOKEN', 'GITHUB_TOKEN', 'GH_TOKEN', 'ACTIONS_ID_TOKEN_REQUEST_TOKEN', 'ACTIONS_ID_TOKEN_REQUEST_URL']) delete childEnv[key]
  let output
  try {
    output = await executeProcess(process.execPath, [config.cliEntrypoint, 'inspect', config.deploymentId,
      '--json', '--non-interactive', '--no-color', '--scope', config.teamId, '--timeout', '30s'],
    { cwd: process.cwd(), env: childEnv, encoding: 'utf8', shell: false, windowsHide: true, timeout: 45000, maxBuffer: 1024 * 1024 })
  } catch (error) {
    return { passed: false, readOnly: true, deploymentMutationAttempted: false, reason: 'CLI_INSPECT_FAILED', diagnostic: sanitizedCliError(error, env) }
  }
  let summary
  try { summary = JSON.parse(output.stdout) } catch { throw new Error('CLI_INSPECT_RESPONSE_INVALID') }
  insist(summary?.id === config.deploymentId && summary.readyState === 'READY' && summary.target === 'production', 'CLI_INSPECT_IDENTITY_MISMATCH')
  const after = await read('vercel', aliasPath)
  insist(after?.deploymentId === config.deploymentId && after.projectId === config.projectId, 'READ_ONLY_BASELINE_CHANGED')
  return { passed: true, readOnly: true, deploymentMutationAttempted: false, deploymentId: config.deploymentId, readyState: 'READY' }
}

export async function inspectCandidate(config, { read }) {
  insist(/^dpl_[A-Za-z0-9_-]{5,95}$/.test(config.candidateId ?? ''), 'READ_ONLY_DIAGNOSTIC_CONFIG_INVALID')
  const body = await read('vercel', '/v13/deployments/' + encodeURIComponent(config.candidateId)
    + '?teamId=' + encodeURIComponent(config.teamId) + '&withGitRepoInfo=true')
  const commit = body?.gitSource?.sha ?? body?.meta?.githubCommitSha
  insist(body?.id === config.candidateId && body.projectId === config.projectId && body.ownerId === config.teamId
    && (!body.team || body.team.id === config.teamId) && body.plan === 'hobby'
    && typeof commit === 'string' && /^[a-f0-9]{40}$/.test(commit)
    && (!body.gitSource?.sha || !body.meta?.githubCommitSha || body.gitSource.sha === body.meta.githubCommitSha)
    && typeof body.url === 'string' && /^[a-z0-9][a-z0-9-]*\.vercel\.app$/.test(body.url), 'READ_ONLY_CANDIDATE_MISMATCH')
  const flag = value => ({ type: value === null ? 'null' : typeof value,
    value: typeof value === 'boolean' || typeof value === 'number' && Number.isFinite(value) ? value : null })
  const state = (value, known) => ({ type: typeof value, value: known.includes(value) ? value : null })
  return { readOnly: true, deploymentId: body.id, commit, url: 'https://' + body.url,
    readyState: state(body.readyState, ['READY', 'BUILDING', 'QUEUED', 'INITIALIZING', 'ERROR', 'CANCELED', 'BLOCKED']),
    readySubstate: state(body.readySubstate, ['STAGED', 'ROLLING', 'PROMOTED']),
    target: state(body.target, ['production', 'preview']),
    autoAssignCustomDomains: flag(body.autoAssignCustomDomains), aliasAssigned: flag(body.aliasAssigned),
    currentConditions: { ready: body.readyState === 'READY', production: body.target === 'production',
      staged: body.readySubstate === 'STAGED', automaticDomainsDisabled: body.autoAssignCustomDomains === false,
      aliasExplicitlyUnassigned: body.aliasAssigned === false } }
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  let result
  try {
    const config = diagnosticConfig(process.env)
    const read = createJsonReader({ vercelToken: process.env.VERCEL_TOKEN, githubToken: process.env.GH_READ_TOKEN })
    result = await inspectProduction(config, process.env, { read })
    if (result.passed && config.candidateId) {
      result.candidate = await inspectCandidate(config, { read })
      try {
        const manifest = JSON.parse(await readFile(new URL('diagnostic-upload-allowlist.json', import.meta.url), 'utf8'))
        const source = await compareCandidateUploads({ ...config, candidateCommit: result.candidate.commit }, manifest, { read })
        const { missing, different, unexpectedReviewedTypes, ...summary } = source
        result.sourceComparison = { ...summary, missingCount: missing.length, differentCount: different.length, unexpectedTypeCount: unexpectedReviewedTypes.length }
        const differences = [...missing.map(path => ({ path, missing: true })), ...different, ...unexpectedReviewedTypes]
        for (let start = 0; start < differences.length; start += 12) {
          console.log('Release candidate source differences: ' + JSON.stringify({ start, total: differences.length, files: differences.slice(start, start + 12) }))
        }
      } catch (error) {
        const allowed = ['SOURCE_DIAGNOSTIC_CONFIG_INVALID', 'DEPLOYMENT_FILE_TREE_INVALID', 'DEPLOYMENT_FILE_UID_INVALID',
          'PROVIDER_READ_FAILED', 'PROVIDER_READ_REJECTED', 'PROVIDER_RESPONSE_TOO_LARGE', 'PROVIDER_RESPONSE_INVALID']
        result.sourceComparison = { available: false, reason: allowed.includes(error.message) ? error.message : 'SOURCE_DIAGNOSTIC_FAILED',
          treeShape: sourceTreeFailureDetails(error) }
      }
    }
  } catch (error) {
    const allowed = ['READ_ONLY_DIAGNOSTIC_NOT_ENABLED', 'READ_ONLY_DIAGNOSTIC_CONFIG_INVALID', 'READ_ONLY_BASELINE_CHANGED',
      'READ_ONLY_DEPLOYMENT_MISMATCH', 'READ_ONLY_CANDIDATE_MISMATCH', 'CLI_INSPECT_RESPONSE_INVALID', 'CLI_INSPECT_IDENTITY_MISMATCH',
      'AUTHENTICATION_REQUIRED', 'PROVIDER_READ_FAILED', 'PROVIDER_READ_REJECTED', 'PROVIDER_RESPONSE_TOO_LARGE', 'PROVIDER_RESPONSE_INVALID']
    result = { passed: false, readOnly: true, deploymentMutationAttempted: false, reason: allowed.includes(error.message) ? error.message : 'READ_ONLY_DIAGNOSTIC_FAILED' }
  }
  await mkdir('artifacts/production-release', { recursive: true })
  await writeFile('artifacts/production-release/cli-diagnostic.json', JSON.stringify(result, null, 2) + '\n')
  console.log('Release CLI diagnostic: ' + JSON.stringify(result))
  process.exitCode = result.passed ? 0 : 1
}

import test from 'node:test'
import assert from 'node:assert/strict'
import { resolve } from 'node:path'
import { diagnosticConfig, inspectProduction, inspectCandidate, sanitizedCliError } from '../../scripts/release/rollback/cli-diagnostic.mjs'

const env = { CIS3610_RELEASE_ENABLED: 'true', CIS3610_RELEASE_MODE: 'cli-diagnostic', GITHUB_ACTIONS: 'true',
  GITHUB_REPOSITORY: 'mfalujo23/neighborhood-listing-platform', GITHUB_REF: 'refs/heads/fix/release-verification',
  GITHUB_WORKFLOW: 'Production release', GITHUB_WORKFLOW_REF: 'mfalujo23/neighborhood-listing-platform/.github/workflows/gated-release.yml@refs/heads/fix/release-verification',
  VERCEL_PROJECT_ID: 'prj_OFSQCQVOcHmNAglmklCMsBjWxzdh', VERCEL_ORG_ID: 'team_W2dezAF82VIlwiKARatvn4UE',
  VERCEL_SCOPE: 'team_W2dezAF82VIlwiKARatvn4UE', CIS3610_PREVIOUS_DEPLOYMENT: 'dpl_existing_sample', CIS3610_PREVIOUS_COMMIT: 'a'.repeat(40),
  RUNNER_TEMP: resolve('temporary-test-runner'), VERCEL_TOKEN: 'private-canary-token', GH_READ_TOKEN: 'private-canary-github',
  ACTIONS_ID_TOKEN_REQUEST_TOKEN: 'private-canary-oidc', ACTIONS_ID_TOKEN_REQUEST_URL: 'https://example.actions.githubusercontent.com/?secret=private-canary-oidc' }
const config = diagnosticConfig(env)
const alias = { alias: 'neighborhood-listing-platform-sable.vercel.app', projectId: config.projectId, deploymentId: config.deploymentId }
const deployment = { id: config.deploymentId, projectId: config.projectId, ownerId: config.teamId, readyState: 'READY', gitSource: { sha: config.commit } }
const read = async (_provider, path) => path.startsWith('/v4/aliases/') ? alias : deployment

test('diagnostic requires its exact mode, repository, branch, workflow and project', () => {
  for (const change of [{ CIS3610_RELEASE_MODE: 'stage-only' }, { CIS3610_RELEASE_ENABLED: 'false' },
    { GITHUB_REPOSITORY: 'other/repository' }, { GITHUB_REF: 'refs/heads/main' }, { VERCEL_PROJECT_ID: 'other-project' },
    { VERCEL_ORG_ID: 'team_other' }, { VERCEL_SCOPE: 'other-account' }, { CIS3610_DIAGNOSTIC_DEPLOYMENT: 'https://elsewhere.example' },
    { GITHUB_WORKFLOW_REF: 'other/path@main' }, { CIS3610_PREVIOUS_DEPLOYMENT: '--logs' }]) {
    assert.throws(() => diagnosticConfig({ ...env, ...change }))
  }
})

test('optional candidate inspection reports exact flag types and preserves current acceptance conditions', async () => {
  const candidateConfig = diagnosticConfig({ ...env, CIS3610_DIAGNOSTIC_DEPLOYMENT: 'dpl_candidate_example' })
  const candidate = { ...deployment, id: candidateConfig.candidateId, plan: 'hobby', url: 'candidate-example.vercel.app',
    readySubstate: 'STAGED', target: 'production', autoAssignCustomDomains: false, aliasAssigned: false,
    env: { PRIVATE_KEY: 'private-canary' }, routes: ['private-canary'] }
  let calls = 0
  const observe = async overrides => inspectCandidate(candidateConfig, { read: async (provider, path) => {
    calls++
    assert.equal(provider, 'vercel')
    assert.equal(path, '/v13/deployments/dpl_candidate_example?teamId=' + candidateConfig.teamId + '&withGitRepoInfo=true')
    return { ...candidate, ...overrides }
  } })
  const normal = await observe({})
  assert.deepEqual(normal.aliasAssigned, { type: 'boolean', value: false })
  assert.equal(normal.currentConditions.aliasExplicitlyUnassigned, true)
  const zero = await observe({ aliasAssigned: 0 })
  assert.deepEqual(zero.aliasAssigned, { type: 'number', value: 0 })
  assert.equal(zero.currentConditions.aliasExplicitlyUnassigned, false)
  const missing = await observe({ autoAssignCustomDomains: undefined, aliasAssigned: { token: 'private-canary' } })
  assert.deepEqual(missing.autoAssignCustomDomains, { type: 'undefined', value: null })
  assert.deepEqual(missing.aliasAssigned, { type: 'object', value: null })
  assert.ok(!JSON.stringify([normal, zero, missing]).includes('private-canary'))
  assert.equal(calls, 3)
})

test('candidate inspection rejects cross-project, cross-team, wrong source metadata and unsafe URLs', async () => {
  const candidateConfig = diagnosticConfig({ ...env, CIS3610_DIAGNOSTIC_DEPLOYMENT: 'dpl_candidate_example' })
  const candidate = { ...deployment, id: candidateConfig.candidateId, plan: 'hobby', url: 'candidate-example.vercel.app' }
  for (const bad of [{ projectId: 'other' }, { ownerId: 'team_other' }, { team: { id: 'team_other' } },
    { id: 'dpl_other' }, { plan: 'pro' }, { meta: { githubCommitSha: 'b'.repeat(40) } },
    { gitSource: { sha: ['a'.repeat(40)] } }, { url: 'elsewhere.example' }, { url: [candidate.url] }]) {
    await assert.rejects(inspectCandidate(candidateConfig, { read: async () => ({ ...candidate, ...bad }) }), /READ_ONLY_CANDIDATE_MISMATCH/)
  }
  assert.equal(diagnosticConfig(env).candidateId, null)
})

test('only inspect is executed after API identity checks; it preserves the Vercel token without putting it in argv', async () => {
  const calls = []; const reads = []
  const result = await inspectProduction(config, env, { read: async (...args) => { reads.push(args); return read(...args) },
    executeProcess: async (binary, args, options) => {
      calls.push(args)
      assert.equal(binary, process.execPath)
      assert.deepEqual(args, [config.cliEntrypoint, 'inspect', config.deploymentId, '--json', '--non-interactive', '--no-color', '--scope', config.teamId, '--timeout', '30s'])
      assert.equal(options.encoding, 'utf8'); assert.equal(options.shell, false); assert.equal(options.timeout, 45000)
      assert.equal(options.env.VERCEL_TOKEN, env.VERCEL_TOKEN)
      assert.equal(options.env.GH_READ_TOKEN, undefined); assert.equal(options.env.ACTIONS_ID_TOKEN_REQUEST_TOKEN, undefined)
      assert.equal(options.env.VERCEL_CLI_USE_NATIVE_BINARY, '0')
      assert.equal(options.env.APP_PRINCIPAL_ENABLED, '1')
      assert.equal(options.env.VERCEL_ORG_ID, config.teamId)
      assert.equal(options.env.VERCEL_PROJECT_ID, config.projectId)
      return { stdout: JSON.stringify({ id: config.deploymentId, readyState: 'READY', target: 'production', routes: ['private-canary'] }) }
    } })
  assert.equal(calls.length, 1); assert.equal(reads.length, 3)
  assert.equal(result.passed, true); assert.equal(result.deploymentMutationAttempted, false)
  assert.ok(!JSON.stringify(result).includes('private-canary'))
})

test('mismatched alias, project, commit or CLI identity blocks without a mutation', async () => {
  let executed = 0
  const executeProcess = async () => { executed++; return { stdout: JSON.stringify({ id: 'dpl_wrong', readyState: 'READY', target: 'production' }) } }
  for (const bad of [{ projectId: 'other' }, { deploymentId: 'dpl_wrong' }, { redirect: 'elsewhere' }]) {
    await assert.rejects(inspectProduction(config, env, { read: async () => ({ ...alias, ...bad }), executeProcess }), /READ_ONLY_BASELINE_CHANGED/)
  }
  for (const bad of [{ ownerId: 'other' }, { projectId: 'other' }, { gitSource: { sha: 'b'.repeat(40) } }, { meta: { githubCommitSha: 'b'.repeat(40) } }]) {
    await assert.rejects(inspectProduction(config, env, { read: async (_provider, path) => path.startsWith('/v4/') ? alias : { ...deployment, ...bad }, executeProcess }), /READ_ONLY_DEPLOYMENT_MISMATCH/)
  }
  assert.equal(executed, 0)
  await assert.rejects(inspectProduction(config, env, { read, executeProcess }), /CLI_INSPECT_IDENTITY_MISMATCH/)
  assert.equal(executed, 1)
})

test('errors redact credential values, encoded values, auth patterns, URLs, paths and email before bounded output', () => {
  const secret = 'quote"space secret&x'; const encoded = encodeURIComponent(secret)
  const jwt = 'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJjYW5hcnkifQ.c2lnbmF0dXJlLWNhbmFyeQ'
  const error = { code: 1, stderr: Buffer.from(`Error: private-canary-token private-canary-github ${secret} ${encoded}\nError: Bearer loose-canary Basic dXNlcjpw\nError: ${jwt} github_pat_unknowncanary "token":"short-canary" password=other-canary\nError: https://host.example/private?key=canary /home/user/private/file "C:\\Private Folder\\secret.txt" person@example.com\nError: not allowed for this operation\nError: extra line\nError: line seven`), stdout: Buffer.from('') }
  const result = sanitizedCliError(error, { ...env, CUSTOM_SECRET: secret })
  const rendered = JSON.stringify(result)
  for (const value of ['private-canary', secret, encoded, 'loose-canary', 'dXNlcjpw', jwt, 'unknowncanary', 'short-canary', 'other-canary', 'host.example', '/home/', 'Private Folder', 'person@example.com', 'line seven']) assert.ok(!rendered.includes(value), value)
  assert.equal(result.stderrType, 'buffer'); assert.equal(result.stdoutType, 'buffer')
  assert.equal(result.errorLines.length, 6); assert.ok(result.errorLines.every(line => line.length <= 300))
  assert.ok(result.errorLines.some(line => line.includes('not allowed for this operation')))
})

test('read-only CLI failure is returned once with useful sanitized text and no retry', async () => {
  let calls = 0
  const result = await inspectProduction(config, env, { read, executeProcess: async () => {
    calls++; throw Object.assign(new Error('private-canary-token'), { code: 1, stdout: '', stderr: 'Error: Action is not allowed by the configured policy. private-canary-token' })
  } })
  assert.equal(calls, 1); assert.equal(result.reason, 'CLI_INSPECT_FAILED')
  assert.equal(result.readOnly, true); assert.equal(result.deploymentMutationAttempted, false)
  assert.ok(result.diagnostic.errorLines[0].includes('not allowed'))
  assert.ok(!JSON.stringify(result).includes('private-canary'))
})

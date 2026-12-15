import test from 'node:test'
import assert from 'node:assert/strict'
import { createVercelCommands, createExecRunner, stageArguments, parseStagedOutput, commandFailureDiagnostic, verifyCliStartup } from '../../scripts/release/rollback/vercel-cli.mjs'
import { resolve, join } from 'node:path'
import { mkdtemp, writeFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'

test('CLI command contract uses only exact promotion/rollback targets and status checks', async () => {
  const calls = []; const cli = createVercelCommands({ scope: 'team_example', projectName: 'neighborhood-listing-platform' }, async args => { calls.push(args) })
  await cli.promote('candidate_test'); await cli.promotionStatus(); await cli.rollback('previous_test'); await cli.rollbackStatus()
  const flags = ['--scope', 'team_example', '--non-interactive', '--no-color', '--timeout', '30s']
  assert.deepEqual(calls, [['promote', 'candidate_test', ...flags], ['promote', 'status', 'neighborhood-listing-platform', ...flags], ['rollback', 'previous_test', ...flags], ['rollback', 'status', 'neighborhood-listing-platform', ...flags]])
  assert.ok(!JSON.stringify(calls).includes('token')); assert.ok(!JSON.stringify(calls).includes('upgrade'))
})
test('stage command never assigns domains and ordinary release explicitly clears drill configuration', () => {
  const args = stageArguments({ scope: 'team_example', localConfig: resolve('temporary-vercel.json'), commit: 'a'.repeat(40) })
  assert.ok(args.includes('--prod')); assert.ok(args.includes('--skip-domain'))
  assert.ok(args.includes('RELEASE_ROLLBACK_DRILL_ORIGIN=')); assert.ok(args.includes('RELEASE_COMMIT_SHA=' + 'a'.repeat(40)))
  assert.throws(() => stageArguments({ scope: '--token', localConfig: resolve('config'), commit: 'a'.repeat(40) }))
  assert.throws(() => stageArguments({ scope: 'personal-account', localConfig: resolve('config'), commit: 'a'.repeat(40) }), /STAGE_CONTEXT_INVALID/)
})
test('CLI target and scope reject option or shell injection', async () => {
  assert.throws(() => createVercelCommands({ scope: '--token', projectName: 'project' }, () => {}), /CLI_CONTEXT_INVALID/)
  assert.throws(() => createVercelCommands({ scope: 'personal-account', projectName: 'project' }, () => {}), /CLI_CONTEXT_INVALID/)
  const calls = []; const cli = createVercelCommands({ scope: 'team_example', projectName: 'project' }, async args => calls.push(args))
  await assert.rejects(cli.rollback('previous; do-other-work'), /DEPLOYMENT_ID_INVALID/)
  await assert.rejects(cli.rollback('https://other-project.example/'), /DEPLOYMENT_ID_INVALID/)
  await assert.rejects(cli.rollback('--force'), /DEPLOYMENT_ID_INVALID/)
  assert.equal(calls.length, 0)
})
test('live process transport is disabled unless deliberately configured', () => {
  assert.throws(() => createExecRunner({}), /LIVE_TRANSPORT_NOT_ENABLED/)
  assert.throws(() => createExecRunner({ enabled: true, cwd: 'relative', cliEntrypoint: 'relative', env: {} }), /LIVE_TRANSPORT_NOT_ENABLED/)
})

const staged = { status: 'ok', deployment: { id: 'dpl_classroom_example', url: 'https://classroom-example.vercel.app',
  readyState: 'READY', target: 'production', productionUrl: null } }

test('pinned noninteractive CLI JSON is parsed; bare text and failed or wrong-target output fail closed', () => {
  assert.deepEqual(parseStagedOutput(JSON.stringify(staged)), { url: staged.deployment.url })
  for (const output of [staged.deployment.url, JSON.stringify({ ...staged, status: 'error' }),
    JSON.stringify({ ...staged, deployment: { ...staged.deployment, readyState: 'BUILDING' } }),
    JSON.stringify({ ...staged, deployment: { ...staged.deployment, target: 'preview' } }),
    JSON.stringify({ ...staged, deployment: { ...staged.deployment, id: 12345 } }),
    JSON.stringify({ ...staged, deployment: { ...staged.deployment, url: [staged.deployment.url] } }),
    JSON.stringify({ ...staged, deployment: { ...staged.deployment, url: 'https://other.example' } }),
    JSON.stringify({ ...staged, deployment: { ...staged.deployment, aliasError: { message: 'private-canary' } } })]) {
    assert.throws(() => parseStagedOutput(output), /^Error: STAGED_CLI_RESPONSE_INVALID$/)
  }
})

test('malformed successful process output has a fixed parser error without echoing private output', async () => {
  const run = createExecRunner({ enabled: true, cliEntrypoint: resolve('test-cli.mjs'), cwd: resolve('.'), env: {},
    executeProcess: async () => ({ stdout: 'private-canary', stderr: 'private-canary' }) })
  await assert.rejects(run(['deploy']), /^Error: STAGED_CLI_RESPONSE_INVALID$/)
})

test('transport uses bounded argument arrays and returns only the API-verifiable staged URL', async () => {
  const calls = []
  const run = createExecRunner({ enabled: true, cliEntrypoint: resolve('test-cli.mjs'), cwd: resolve('.'), env: {},
    executeProcess: async (...args) => { calls.push(args); return { stdout: JSON.stringify(staged), stderr: 'private-canary' } } })
  const args = stageArguments({ scope: 'team_example', localConfig: resolve('config.json'), commit: 'a'.repeat(40) })
  assert.ok(args.includes('--json'))
  assert.deepEqual(await run(args), { url: staged.deployment.url })
  assert.deepEqual(calls[0][1], [resolve('test-cli.mjs'), ...args])
  assert.equal(calls[0][2].shell, false)
  assert.equal(calls[0][2].timeout, 600000)
  assert.equal(calls[0][2].env.VERCEL_CLI_USE_NATIVE_BINARY, '0')
  assert.equal(calls[0][2].env.APP_PRINCIPAL_ENABLED, '1')
})

test('app-token compatibility applies to promotion and rollback without changing credentials or team', async () => {
  const env = { VERCEL_TOKEN: 'private-canary', VERCEL_ORG_ID: 'team_example', VERCEL_PROJECT_ID: 'prj_example', APP_PRINCIPAL_ENABLED: '0' }
  let calls = 0
  const run = createExecRunner({ enabled: true, cliEntrypoint: resolve('test-cli.mjs'), cwd: resolve('.'), env,
    executeProcess: async (_binary, _args, options) => {
      calls++
      assert.equal(options.env.APP_PRINCIPAL_ENABLED, '1')
      assert.equal(options.env.VERCEL_TOKEN, env.VERCEL_TOKEN)
      assert.equal(options.env.VERCEL_ORG_ID, env.VERCEL_ORG_ID)
      assert.equal(options.env.VERCEL_PROJECT_ID, env.VERCEL_PROJECT_ID)
      return { stdout: 'private-canary', stderr: 'private-canary' }
    } })
  assert.deepEqual(await run(['promote', 'dpl_sample']), { returned: true })
  assert.deepEqual(await run(['rollback', 'dpl_sample']), { returned: true })
  assert.equal(calls, 2)
  assert.equal(env.APP_PRINCIPAL_ENABLED, '0')
})

test('pinned startup checks metadata and version without authentication or native dispatch', async () => {
  const packageRoot = await mkdtemp(join(tmpdir(), 'coursework-cli-startup-'))
  try {
    await writeFile(join(packageRoot, 'package.json'), JSON.stringify({ name: 'vercel', version: '65.4.0', bin: { vercel: './dist/vc.js' } }))
    const env = { PATH: 'test-path', VERCEL_TOKEN: 'private-canary', GH_READ_TOKEN: 'private-canary', GITHUB_TOKEN: 'private-canary',
      ACTIONS_ID_TOKEN_REQUEST_TOKEN: 'private-canary', ACTIONS_ID_TOKEN_REQUEST_URL: 'private-canary', VERCEL_CLI_USE_NATIVE_BINARY: '1' }
    let calls = 0
    const result = await verifyCliStartup({ packageRoot, env, executeProcess: async (binary, args, options) => {
      calls++
      assert.equal(binary, process.execPath)
      assert.deepEqual(args, [join(packageRoot, 'dist/vc.js'), '--version'])
      assert.equal(options.shell, false)
      assert.equal(options.timeout, 20000)
      assert.equal(options.env.VERCEL_CLI_USE_NATIVE_BINARY, '0')
      assert.equal(options.env.VERCEL_TELEMETRY_DISABLED, '1')
      assert.ok(!JSON.stringify(options.env).includes('private-canary'))
      return { stdout: '65.4.0\n', stderr: 'Vercel CLI 65.4.0\n' }
    } })
    assert.deepEqual(result, { passed: true, version: '65.4.0', entry: 'dist/vc.js', runtime: 'javascript', authenticated: false })
    assert.equal(calls, 1)
    assert.equal(env.VERCEL_TOKEN, 'private-canary', 'The caller environment stays unchanged.')
    await writeFile(join(packageRoot, 'package.json'), JSON.stringify({ name: 'vercel', version: '66.0.0', bin: { vercel: './dist/vc.js' } }))
    await assert.rejects(verifyCliStartup({ packageRoot, env, executeProcess: async () => { calls++; throw new Error('Unexpected execution') } }), /CLI_PACKAGE_MISMATCH/)
    assert.equal(calls, 1)
  } finally { await rm(packageRoot, { recursive: true, force: true }) }
})

test('startup errors and wrong versions fail before any authentication and never echo raw process data', async () => {
  const packageRoot = await mkdtemp(join(tmpdir(), 'coursework-cli-startup-'))
  const reports = []
  try {
    await writeFile(join(packageRoot, 'package.json'), JSON.stringify({ name: 'vercel', version: '65.4.0', bin: { vercel: 'dist/vc.js' } }))
    await assert.rejects(verifyCliStartup({ packageRoot, env: {}, executeProcess: async () => ({ stdout: 'private-canary', stderr: '' }) }), /CLI_VERSION_MISMATCH/)
    await assert.rejects(verifyCliStartup({ packageRoot, env: {}, report: value => reports.push(value),
      executeProcess: async () => { throw Object.assign(new Error('private-canary'), { code: 'ENOENT', stderr: 'private-canary' }) } }), /CLI_STARTUP_FAILED/)
    assert.deepEqual(reports, [{ operation: 'version', exitCode: null, killed: false, stdoutFormat: 'other', processError: 'ENOENT' }])
  } finally { await rm(packageRoot, { recursive: true, force: true }) }
})

test('stderr categories are fixed labels, including stderr JSON, and never contain matched text', () => {
  const result = commandFailureDiagnostic('deploy', { code: 1, stderr: 'Error: Cannot find module private-canary; unknown or unexpected option private-canary; token is invalid; forbidden scope; project settings required' })
  assert.deepEqual(result.stderrMarkers, ['MODULE_MISSING', 'UNKNOWN_OPTION', 'TOKEN_INVALID', 'FORBIDDEN_SCOPE', 'PROJECT_SETTINGS_REQUIRED'])
  assert.ok(!JSON.stringify(result).includes('private-canary'))
  const json = commandFailureDiagnostic('deploy', { code: 1, stderr: JSON.stringify({ status: 'error', reason: 'login_required', message: 'private-canary' }) })
  assert.equal(json.cliReason, 'login_required')
  assert.equal(json.stdoutFormat, 'other')
  assert.ok(!JSON.stringify(json).includes('private-canary'))
  const unknown = commandFailureDiagnostic('deploy', { code: 1, stderr: 'unrecognized private-canary' })
  assert.equal(unknown.stderrMarkers, undefined)
})

test('failed CLI output exposes only fixed diagnostic fields and remains uncertain without retry', async () => {
  const reports = []; let calls = 0
  const error = Object.assign(new Error('private-canary'), { code: 1, killed: false,
    stdout: JSON.stringify({ status: 'error', reason: 'permission_denied', message: 'private-canary', next: [{ command: 'private-canary' }] }),
    stderr: 'private-canary', cmd: 'private-canary' })
  const run = createExecRunner({ enabled: true, cliEntrypoint: resolve('test-cli.mjs'), cwd: resolve('.'), env: {},
    executeProcess: async () => { calls++; throw error }, report: value => reports.push(value) })
  await assert.rejects(run(['deploy']), /^Error: VERCEL_COMMAND_OUTCOME_UNCERTAIN$/)
  assert.equal(calls, 1)
  assert.deepEqual(reports, [{ operation: 'deploy', exitCode: 1, killed: false, stdoutFormat: 'json', cliStatus: 'error', cliReason: 'permission_denied' }])
  assert.ok(!JSON.stringify(reports).includes('private-canary'))
  assert.deepEqual(commandFailureDiagnostic('deploy', { code: 'PRIVATE_CANARY', stdout: '{"reason":"PRIVATE_CANARY"}', stderr: 'PRIVATE_CANARY' }),
    { operation: 'deploy', exitCode: null, killed: false, stdoutFormat: 'json' })
})

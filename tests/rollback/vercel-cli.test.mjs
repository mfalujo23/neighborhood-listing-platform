import test from 'node:test'
import assert from 'node:assert/strict'
import { createVercelCommands, createExecRunner, stageArguments, parseStagedOutput, commandFailureDiagnostic } from '../../scripts/release/rollback/vercel-cli.mjs'
import { resolve } from 'node:path'

test('CLI command contract uses only exact promotion/rollback targets and status checks', async () => {
  const calls = []; const cli = createVercelCommands({ scope: 'mfalujo23', projectName: 'neighborhood-listing-platform' }, async args => { calls.push(args) })
  await cli.promote('candidate_test'); await cli.promotionStatus(); await cli.rollback('previous_test'); await cli.rollbackStatus()
  const flags = ['--scope', 'mfalujo23', '--non-interactive', '--no-color', '--timeout', '30s']
  assert.deepEqual(calls, [['promote', 'candidate_test', ...flags], ['promote', 'status', 'neighborhood-listing-platform', ...flags], ['rollback', 'previous_test', ...flags], ['rollback', 'status', 'neighborhood-listing-platform', ...flags]])
  assert.ok(!JSON.stringify(calls).includes('token')); assert.ok(!JSON.stringify(calls).includes('upgrade'))
})
test('stage command never assigns domains and ordinary release explicitly clears drill configuration', () => {
  const args = stageArguments({ scope: 'mfalujo23', localConfig: resolve('temporary-vercel.json'), commit: 'a'.repeat(40) })
  assert.ok(args.includes('--prod')); assert.ok(args.includes('--skip-domain'))
  assert.ok(args.includes('RELEASE_ROLLBACK_DRILL_ORIGIN=')); assert.ok(args.includes('RELEASE_COMMIT_SHA=' + 'a'.repeat(40)))
  assert.throws(() => stageArguments({ scope: '--token', localConfig: resolve('config'), commit: 'a'.repeat(40) }))
})
test('CLI target and scope reject option or shell injection', async () => {
  assert.throws(() => createVercelCommands({ scope: '--token', projectName: 'project' }, () => {}), /CLI_CONTEXT_INVALID/)
  const calls = []; const cli = createVercelCommands({ scope: 'mfalujo23', projectName: 'project' }, async args => calls.push(args))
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
  const args = stageArguments({ scope: 'mfalujo23', localConfig: resolve('config.json'), commit: 'a'.repeat(40) })
  assert.ok(args.includes('--json'))
  assert.deepEqual(await run(args), { url: staged.deployment.url })
  assert.deepEqual(calls[0][1], [resolve('test-cli.mjs'), ...args])
  assert.equal(calls[0][2].shell, false)
  assert.equal(calls[0][2].timeout, 600000)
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

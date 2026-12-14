import test from 'node:test'
import assert from 'node:assert/strict'
import { createVercelCommands, createExecRunner, stageArguments } from '../../scripts/release/rollback/vercel-cli.mjs'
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

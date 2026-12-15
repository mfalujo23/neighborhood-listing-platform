import test from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { createJsonReader, createVercelObserver } from '../../scripts/release/rollback/vercel-observer.mjs'

const workflow = 'name: Production release\nconcurrency:\n  group: cis3610-production-release\n  cancel-in-progress: false\n'
const config = { projectId: 'prj_test_coursework', teamId: 'team_test_coursework', repository: 'example/coursework',
  commit: 'a'.repeat(40), runId: '123456', runAttempt: 1, workflowDigest: createHash('sha256').update(workflow).digest('hex'),
  workflowPath: '.github/workflows/gated-release.yml', workflowName: 'Production release',
  releaseBranch: 'fix/release-verification', productionBranch: 'setup/coursework', productionOrigin: 'https://coursework.vercel.app' }
const content = text => ({ type: 'file', encoding: 'base64', size: Buffer.byteLength(text), content: Buffer.from(text).toString('base64') })
function fixture() {
  const bodies = {
    project: { id: config.projectId, accountId: config.teamId, commandForIgnoringBuildStep: 'exit 0',
      link: { type: 'github', org: 'example', repo: 'coursework', productionBranch: config.productionBranch } },
    deployment: { id: 'dpl_test_coursework', projectId: config.projectId, ownerId: config.teamId, plan: 'hobby',
      url: 'candidate-coursework.vercel.app', gitSource: { sha: config.commit }, meta: { githubCommitSha: config.commit },
      readyState: 'READY', readySubstate: 'STAGED', target: 'production', autoAssignCustomDomains: false, aliasAssigned: false },
    alias: { alias: 'coursework.vercel.app', projectId: config.projectId, deploymentId: 'dpl_test_coursework' },
    pending: { deployments: [], pagination: { next: null } }, json: null, ts: null, toml: null, legacy: null, workflow: content(workflow),
    run: { id: 123456, run_attempt: 1, name: config.workflowName, head_sha: config.commit, head_branch: config.releaseBranch,
      status: 'in_progress', event: 'push', path: config.workflowPath, repository: { full_name: config.repository } },
  }
  const calls = []
  const read = async (provider, path) => {
    calls.push([provider, path])
    const key = path.includes('/v9/projects/') ? 'project' : path.includes('/v13/deployments/') ? 'deployment'
      : path.includes('/v4/aliases/') ? 'alias' : path.includes('/v7/deployments?') ? 'pending'
      : path.includes('/contents/vercel.json?') ? 'json' : path.includes('/contents/vercel.ts?') ? 'ts'
      : path.includes('/contents/vercel.toml?') ? 'toml' : path.includes('/contents/now.json?') ? 'legacy'
      : path.includes('/contents/.github/') ? 'workflow' : path.includes('/actions/runs/') ? 'run' : null
    assert.ok(key, 'Unknown endpoint')
    return structuredClone(bodies[key])
  }
  return { bodies, calls, observer: createVercelObserver(config, { read, now: () => 1234 }) }
}

test('provider observations bind team/project/branch, actual run and persistent barrier', async () => {
  const f = fixture(); const controls = await f.observer.controls()
  assert.equal(controls.checkedAt, 1234); assert.equal(controls.independentPromotionBlocked, true)
  const production = await f.observer.currentProduction()
  assert.equal(production.commit, config.commit); assert.equal(production.id, 'dpl_test_coursework')
  assert.ok(f.calls.filter(([provider]) => provider === 'vercel').every(([, path]) => path.includes('teamId=team_test_coursework')))
})
for (const [name, alter] of [
  ['wrong account', b => { b.project.accountId = 'team_other' }],
  ['wrong project', b => { b.project.id = 'prj_other' }],
  ['changed production branch', b => { b.project.link.productionBranch = 'main' }],
  ['Git build barrier missing', b => { b.project.commandForIgnoringBuildStep = 'exit 1' }],
  ['repository override', b => { b.json = content('{"ignoreCommand":"exit 1"}') }],
  ['dynamic config', b => { b.ts = content('export default {}') }],
  ['TOML config', b => { b.toml = content('ignoreCommand = "exit 1"') }],
  ['legacy config', b => { b.legacy = content('{"ignoreCommand":"exit 1"}') }],
  ['malformed config', b => { b.json = content('{') }],
  ['concurrent production build', b => { b.pending.deployments = [{ id: 'dpl_test_coursework' }]; b.deployment.readyState = 'BUILDING' }],
  ['ready automatic promotion pending', b => { b.pending.deployments = [{ id: 'dpl_test_coursework' }]; b.deployment.autoAssignCustomDomains = true }],
  ['pending results truncated', b => { b.pending.pagination.next = 123 }],
  ['different commit run', b => { b.run.head_sha = 'b'.repeat(40) }],
  ['different branch run', b => { b.run.head_branch = 'main' }],
  ['untrusted pull request run', b => { b.run.event = 'pull_request' }],
  ['completed run', b => { b.run.status = 'completed' }],
  ['workflow replaced', b => { b.workflow = content('name: other') }],
]) test('control check fails closed: ' + name, async () => {
  const f = fixture(); alter(f.bodies); await assert.rejects(f.observer.controls())
})
for (const [name, alter] of [
  ['another project', b => { b.deployment.projectId = 'prj_other' }],
  ['another owner', b => { b.deployment.ownerId = 'team_other' }],
  ['conflicting source', b => { b.deployment.meta.githubCommitSha = 'b'.repeat(40) }],
  ['unsafe hostname', b => { b.deployment.url = 'candidate.vercel.app.attacker.test' }],
  ['different plan', b => { b.deployment.plan = 'pro' }],
]) test('deployment identity rejects ' + name, async () => {
  const f = fixture(); alter(f.bodies); await assert.rejects(f.observer.deployment('dpl_test_coursework'))
})
test('alias redirect or changed project cannot be reported as current production', async () => {
  const f = fixture(); f.bodies.alias.redirect = 'other.example'; await assert.rejects(f.observer.currentProduction())
  delete f.bodies.alias.redirect; f.bodies.alias.projectId = 'prj_other'; await assert.rejects(f.observer.currentProduction())
})

test('a staged deployment can have a general alias while the public site remains on its previous release', async () => {
  const f = fixture()
  f.bodies.deployment.aliasAssigned = true
  f.bodies.alias.deploymentId = 'dpl_previous_coursework'
  assert.equal((await f.observer.deployment('dpl_test_coursework')).domainsAssigned, false)
  f.bodies.pending.deployments = [{ id: 'dpl_test_coursework' }]
  assert.equal((await f.observer.controls()).independentPromotionBlocked, true)
  f.bodies.alias.deploymentId = 'dpl_test_coursework'
  assert.equal((await f.observer.deployment('dpl_test_coursework')).domainsAssigned, true)
  await assert.rejects(f.observer.controls(), /OTHER_PRODUCTION_PROMOTION_PENDING/)
})

test('general alias success cannot bypass unknown or automatic-promotion state', async () => {
  for (const change of [{ autoAssignCustomDomains: true }, { autoAssignCustomDomains: undefined },
    { readySubstate: undefined }, { readySubstate: 'ROLLING' }, { readyState: 'BUILDING' }]) {
    const f = fixture()
    Object.assign(f.bodies.deployment, { aliasAssigned: true }, change)
    f.bodies.alias.deploymentId = 'dpl_previous_coursework'
    f.bodies.pending.deployments = [{ id: 'dpl_test_coursework' }]
    assert.equal((await f.observer.deployment('dpl_test_coursework')).domainsAssigned, true)
    await assert.rejects(f.observer.controls(), /OTHER_PRODUCTION_PROMOTION_PENDING/)
  }
})

test('staged readiness is not accepted if the current public alias cannot be verified', async () => {
  for (const change of [{ projectId: 'other_project' }, { redirect: 'https://elsewhere.example' }, { deletedAt: 1 }]) {
    const f = fixture()
    Object.assign(f.bodies.alias, change)
    await assert.rejects(f.observer.deployment('dpl_test_coursework'), /PRODUCTION_ALIAS_MISMATCH/)
  }
})
test('GET transport fixes hosts, refuses redirects and does not return credential-bearing errors', async () => {
  const calls = []
  const read = createJsonReader({ vercelToken: 'test-credential-only', githubToken: 'test-github-only', fetchImpl: async (url, options) => {
    calls.push({ url: url.toString(), options }); return new Response('{"id":"test"}', { status: 200 })
  } })
  assert.deepEqual(await read('vercel', '/v9/projects/test'), { id: 'test' })
  assert.equal(calls[0].options.method, 'GET'); assert.equal(calls[0].options.redirect, 'error')
  await assert.rejects(read('vercel', '//attacker.test/path'), /API_TARGET_INVALID/)
  const rejected = createJsonReader({ vercelToken: 'test-credential-only', githubToken: 'test-github-only', fetchImpl: async () => { throw new Error('test-credential-only') } })
  await assert.rejects(rejected('vercel', '/v9/projects/test'), error => error.message === 'PROVIDER_READ_FAILED')
})
test('HTTP permission failure is not a successful observation; only requested 404 is optional', async () => {
  const make = status => createJsonReader({ vercelToken: 'synthetic', githubToken: 'synthetic', fetchImpl: async () => new Response('', { status }) })
  await assert.rejects(make(403)('vercel', '/v9/projects/test'), /PROVIDER_READ_REJECTED/)
  assert.equal(await make(404)('github', '/repos/example/test/contents/vercel.json', { allow404: true }), null)
  await assert.rejects(make(404)('vercel', '/v9/projects/test'), /PROVIDER_READ_REJECTED/)
})

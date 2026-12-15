import { createHash } from 'node:crypto'
import { readFile, writeFile, mkdir, mkdtemp, rm, access } from 'node:fs/promises'
import { resolve, join } from 'node:path'
import { tmpdir } from 'node:os'
import { setTimeout as pause } from 'node:timers/promises'
import { sourceManifest, root } from '../source.mjs'
import { prepareSourceDiagnostic } from '../source-diagnostic.mjs'
import { smoke } from '../smoke.mjs'
import { createJsonReader, createVercelObserver } from './vercel-observer.mjs'
import { createExecRunner, createVercelCommands, stageArguments } from './vercel-cli.mjs'
import { runReleaseJob, verifyEvidence, stagedFetch } from './release-job.mjs'
import { workloadToken } from './workload-token.mjs'

const env = process.env
const out = resolve(root, 'artifacts/production-release')
let temporary
let cleanupSourceDiagnostic
let result
try {
  if (env.CIS3610_RELEASE_ENABLED !== 'true' || env.GITHUB_ACTIONS !== 'true'
    || env.GITHUB_REPOSITORY !== 'mfalujo23/neighborhood-listing-platform'
    || env.GITHUB_REF !== 'refs/heads/fix/release-verification'
    || env.GITHUB_WORKFLOW !== 'Production release'
    || env.GITHUB_WORKFLOW_REF !== 'mfalujo23/neighborhood-listing-platform/.github/workflows/gated-release.yml@refs/heads/fix/release-verification'
    || !['push', 'workflow_dispatch'].includes(env.GITHUB_EVENT_NAME)) throw new Error('LIVE_RELEASE_NOT_ENABLED')
  const manifest = JSON.parse(await readFile(resolve(root, 'artifacts/verified/source-manifest.json'), 'utf8'))
  const summary = JSON.parse(await readFile(resolve(root, 'artifacts/verified/summary.json'), 'utf8'))
  const measured = await sourceManifest()
  verifyEvidence({ manifest, measured, summary })
  const workflow = await readFile(resolve(root, '.github/workflows/gated-release.yml'))
  const config = { projectId: env.VERCEL_PROJECT_ID, teamId: env.VERCEL_ORG_ID, repository: env.GITHUB_REPOSITORY,
    commit: env.GITHUB_SHA, runId: env.GITHUB_RUN_ID, runAttempt: Number(env.GITHUB_RUN_ATTEMPT),
    workflowDigest: createHash('sha256').update(workflow).digest('hex'), workflowName: 'Production release',
    workflowPath: '.github/workflows/gated-release.yml', releaseBranch: 'fix/release-verification',
    productionBranch: env.CIS3610_PRODUCTION_BRANCH, productionOrigin: 'https://neighborhood-listing-platform-sable.vercel.app',
    plan: 'hobby', pollAttempts: 20, pollDelayMs: 1500 }
  const previous = { id: env.CIS3610_PREVIOUS_DEPLOYMENT, projectId: config.projectId,
    commit: env.CIS3610_PREVIOUS_COMMIT, sourceDigest: env.CIS3610_PREVIOUS_DIGEST }
  if (!/^[A-Za-z0-9][A-Za-z0-9_-]{4,99}$/.test(previous.id ?? '') || !/^[a-f0-9]{40}$/.test(previous.commit ?? '')
    || (env.CIS3610_RELEASE_MODE !== 'stage-only' && !/^[a-f0-9]{64}$/.test(previous.sourceDigest ?? ''))) throw new Error('PREVIOUS_RELEASE_CONFIG_INVALID')
  const read = createJsonReader({ vercelToken: env.VERCEL_TOKEN, githubToken: env.GH_READ_TOKEN })
  const observer = createVercelObserver(config, { read })
  const cliEnv = { ...env, VERCEL_TELEMETRY_DISABLED: '1' }
  delete cliEnv.GH_READ_TOKEN
  delete cliEnv.ACTIONS_ID_TOKEN_REQUEST_TOKEN
  delete cliEnv.ACTIONS_ID_TOKEN_REQUEST_URL
  const run = createExecRunner({ enabled: true, cliEntrypoint: resolve(env.RUNNER_TEMP, 'vercel-cli/node_modules/vercel/dist/vc.js'),
    cwd: root, env: cliEnv })
  const cli = createVercelCommands({ scope: env.VERCEL_SCOPE, projectName: 'neighborhood-listing-platform' }, run)
  let stagedOrigin
  let configJson = {}
  for (const path of ['vercel.ts', 'vercel.toml', 'now.json']) {
    try { await access(resolve(root, path)); throw new Error('UNREVIEWED_LOCAL_VERCEL_CONFIG') }
    catch (error) { if (error.code !== 'ENOENT') throw error }
  }
  try { configJson = JSON.parse(await readFile(resolve(root, 'vercel.json'), 'utf8')) }
  catch (error) { if (error.code !== 'ENOENT') throw new Error('LOCAL_VERCEL_CONFIG_INVALID') }
  if (!configJson || typeof configJson !== 'object' || Array.isArray(configJson)) throw new Error('LOCAL_VERCEL_CONFIG_INVALID')
  temporary = await mkdtemp(join(tmpdir(), 'coursework-release-'))
  const localConfig = join(temporary, 'vercel.json')
  await writeFile(localConfig, JSON.stringify({ ...configJson, ignoreCommand: 'exit 1',
    installCommand: 'npm ci --ignore-scripts' }), { mode: 0o600 })
  const smokeReports = []
  const io = { ...observer, ...cli, now: Date.now, wait: pause,
    stage: async ({ commit, drillOrigin }) => {
      if (env.CIS3610_RELEASE_MODE === 'stage-only') cleanupSourceDiagnostic = await prepareSourceDiagnostic(root, manifest)
      const staged = await run(stageArguments({ scope: env.VERCEL_SCOPE, localConfig, commit, drillOrigin }))
      // Verify ownership/source before attaching the workload identity to this origin.
      const observed = await observer.deployment(new URL(staged.url).hostname)
      if (observed.commit !== commit || !observed.ready || observed.domainsAssigned || observed.target !== 'production'
        || observed.url !== staged.url) throw new Error('STAGED_IDENTITY_NOT_VERIFIED')
      stagedOrigin = staged.url
      return staged
    },
    smoke: async request => {
      let fetchImpl
      if (request.base === stagedOrigin) {
        const token = await workloadToken({ requestUrl: env.ACTIONS_ID_TOKEN_REQUEST_URL,
          requestToken: env.ACTIONS_ID_TOKEN_REQUEST_TOKEN, audience: 'https://github.com/mfalujo23' })
        fetchImpl = stagedFetch({ stagedOrigin, oidcToken: token })
      }
      const report = await smoke({ ...request, ...(fetchImpl ? { fetchImpl } : {}) })
      const evidence = { origin: request.base, ...report }
      smokeReports.push(evidence)
      console.log('Release smoke: ' + JSON.stringify(evidence))
      return report
    },
  }
  try { result = await runReleaseJob({ mode: env.CIS3610_RELEASE_MODE, config, previous, sourceDigest: measured.digest }, io) }
  finally {
    await mkdir(out, { recursive: true })
    await writeFile(resolve(out, 'smoke.json'), JSON.stringify(smokeReports, null, 2) + '\n')
  }
} catch (error) {
  const code = typeof error.message === 'string' && /^[A-Z0-9_]+$/.test(error.message) ? error.message : 'RELEASE_CHECK_FAILED'
  result = { candidateState: 'failed', exitCode: 1, reason: code, hostedRollbackVerified: false, databaseRollbackPerformed: false }
} finally {
  if (cleanupSourceDiagnostic) await cleanupSourceDiagnostic()
  if (temporary) await rm(temporary, { recursive: true, force: true })
  await mkdir(out, { recursive: true })
  await writeFile(resolve(out, 'result.json'), JSON.stringify(result, null, 2) + '\n')
  console.log(JSON.stringify(result))
  process.exitCode = result.exitCode
}

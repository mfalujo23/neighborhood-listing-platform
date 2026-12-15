import { createHash } from 'node:crypto'

const sha = /^[a-f0-9]{40}$/
const identifier = /^[A-Za-z0-9][A-Za-z0-9_-]{4,99}$/
const repository = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/
const fail = code => { throw new Error(code) }
const insist = (value, code) => { if (!value) fail(code) }

/** GET-only API transport. Raw provider responses and authorization are never logged. */
export function createJsonReader({ vercelToken, githubToken, fetchImpl = fetch }) {
  insist(typeof vercelToken === 'string' && vercelToken.length > 0
    && typeof githubToken === 'string' && githubToken.length > 0, 'AUTHENTICATION_REQUIRED')
  return async (provider, path, { allow404 = false } = {}) => {
    insist(['vercel', 'github'].includes(provider) && path.startsWith('/') && !path.startsWith('//'), 'API_TARGET_INVALID')
    const base = provider === 'vercel' ? 'https://api.vercel.com' : 'https://api.github.com'
    const url = new URL(path, base)
    insist(url.origin === base && !url.username && !url.password, 'API_TARGET_INVALID')
    let response
    try {
      response = await fetchImpl(url, { method: 'GET', redirect: 'error', cache: 'no-store',
        signal: AbortSignal.timeout(10000), headers: {
          Authorization: 'Bearer ' + (provider === 'vercel' ? vercelToken : githubToken),
          Accept: 'application/json', 'User-Agent': 'coursework-release-check',
          ...(provider === 'github' ? { 'X-GitHub-Api-Version': '2022-11-28' } : {}),
        } })
    } catch { fail('PROVIDER_READ_FAILED') }
    if (response.status === 404 && allow404) return null
    insist(response.status === 200, 'PROVIDER_READ_REJECTED')
    try {
      let size = 0
      const chunks = []
      for await (const chunk of response.body) {
        size += chunk.length
        if (size > 2 * 1024 * 1024) { await response.body.cancel?.().catch(() => {}); fail('PROVIDER_RESPONSE_TOO_LARGE') }
        chunks.push(Buffer.from(chunk))
      }
      return JSON.parse(Buffer.concat(chunks).toString('utf8'))
    } catch { fail('PROVIDER_RESPONSE_INVALID') }
  }
}

function fileText(body) {
  if (body === null) return null
  insist(body?.type === 'file' && body.encoding === 'base64' && typeof body.content === 'string'
    && body.size <= 1000000, 'REPOSITORY_FILE_INVALID')
  return Buffer.from(body.content, 'base64').toString('utf8')
}

/** Observations are derived from documented API fields, never caller success booleans. */
export function createVercelObserver(config, { read, now = Date.now }) {
  insist(identifier.test(config.projectId ?? '') && identifier.test(config.teamId ?? '')
    && repository.test(config.repository ?? '') && sha.test(config.commit ?? '')
    && /^\d+$/.test(String(config.runId ?? '')) && Number.isInteger(config.runAttempt) && config.runAttempt > 0
    && /^[a-f0-9]{64}$/.test(config.workflowDigest ?? '')
    && config.workflowPath === '.github/workflows/gated-release.yml'
    && config.workflowName === 'Production release'
    && config.releaseBranch === 'fix/release-verification'
    && typeof config.productionBranch === 'string' && config.productionBranch.length > 0
    && !/[\s\u0000-\u001f]/.test(config.productionBranch), 'OBSERVER_CONFIG_INVALID')
  const origin = new URL(config.productionOrigin)
  insist(origin.protocol === 'https:' && origin.pathname === '/' && !origin.search && !origin.hash
    && !origin.port && !origin.username && !origin.password, 'PRODUCTION_ORIGIN_INVALID')
  const query = '?teamId=' + encodeURIComponent(config.teamId)
  const repoPath = '/repos/' + config.repository
  async function contents(path, ref) {
    return fileText(await read('github', `${repoPath}/contents/${path}?ref=${encodeURIComponent(ref)}`, { allow404: true }))
  }
  async function project() {
    const body = await read('vercel', '/v9/projects/' + encodeURIComponent(config.projectId) + query)
    insist(body?.id === config.projectId && body.accountId === config.teamId
      && (!body.rootDirectory || body.rootDirectory === '.') && body.link?.type === 'github'
      && body.link.org + '/' + body.link.repo === config.repository
      && body.link.productionBranch === config.productionBranch, 'PROJECT_IDENTITY_MISMATCH')
    return body
  }
  async function deploymentData(idOrHost) {
    insist(identifier.test(idOrHost ?? '') || /^[a-z0-9][a-z0-9-]*\.vercel\.app$/.test(idOrHost ?? ''), 'DEPLOYMENT_REFERENCE_INVALID')
    const body = await read('vercel', '/v13/deployments/' + encodeURIComponent(idOrHost) + query + '&withGitRepoInfo=true')
    const commit = body?.gitSource?.sha ?? body?.meta?.githubCommitSha
    insist(identifier.test(body?.id ?? '') && body.projectId === config.projectId && body.ownerId === config.teamId
      && (!body.team || body.team.id === config.teamId) && body.plan === 'hobby' && sha.test(commit ?? '')
      && (!body.gitSource?.sha || !body.meta?.githubCommitSha || body.gitSource.sha === body.meta.githubCommitSha)
      && /^[a-z0-9][a-z0-9-]*\.vercel\.app$/.test(body.url ?? ''), 'DEPLOYMENT_IDENTITY_MISMATCH')
    let unpromoted = body.readyState === 'READY' && body.target === 'production'
      && body.readySubstate === 'STAGED' && body.autoAssignCustomDomains === false
    if (unpromoted) {
      // aliasAssigned covers general deployment aliases, including staged releases.
      // The public site's actual alias must still belong to another deployment.
      const alias = await productionAlias()
      unpromoted = alias.deploymentId !== body.id
    }
    return { body, normalized: { id: body.id, projectId: body.projectId, commit, ready: body.readyState === 'READY',
      target: body.target, domainsAssigned: !unpromoted, url: 'https://' + body.url } }
  }
  const deployment = async id => (await deploymentData(id)).normalized
  async function productionAlias() {
    const body = await read('vercel', '/v4/aliases/' + encodeURIComponent(origin.hostname) + query
      + '&projectId=' + encodeURIComponent(config.projectId))
    insist(body?.alias === origin.hostname && body.projectId === config.projectId && identifier.test(body.deploymentId ?? '')
      && !body.redirect && !body.deletedAt && (!body.deployment || body.deployment.id === body.deploymentId), 'PRODUCTION_ALIAS_MISMATCH')
    return body
  }
  async function currentProduction() {
    return deployment((await productionAlias()).deploymentId)
  }
  async function controls() {
    const body = await project()
    insist(body.commandForIgnoringBuildStep?.trim() === 'exit 0', 'GIT_BUILD_BARRIER_NOT_SET')
    // A repository-level override takes priority over the project setting.
    const json = await contents('vercel.json', config.productionBranch)
    const ts = await contents('vercel.ts', config.productionBranch)
    const toml = await contents('vercel.toml', config.productionBranch)
    const legacy = await contents('now.json', config.productionBranch)
    insist(ts === null && toml === null && legacy === null, 'OTHER_PRODUCTION_CONFIG_NOT_REVIEWED')
    if (json !== null) {
      let parsed
      try { parsed = JSON.parse(json) } catch { fail('PRODUCTION_CONFIG_INVALID') }
      insist(parsed && typeof parsed === 'object' && !Array.isArray(parsed)
        && (!Object.hasOwn(parsed, 'ignoreCommand') || parsed.ignoreCommand === 'exit 0'), 'PRODUCTION_CONFIG_BYPASSES_BARRIER')
    }
    let until
    let count = 0
    do {
      const page = await read('vercel', '/v7/deployments' + query + '&projectId=' + encodeURIComponent(config.projectId)
        + '&target=production&state=READY,BUILDING,QUEUED,INITIALIZING&limit=20' + (until ? '&until=' + until : ''))
      insist(Array.isArray(page?.deployments), 'PRODUCTION_DEPLOYMENT_LIST_INVALID')
      count += page.deployments.length
      insist(count <= 100, 'PRODUCTION_DEPLOYMENT_LIST_LIMIT')
      for (const row of page.deployments) {
        const observed = await deploymentData(row.uid ?? row.id)
        const item = observed.body
        insist(item.readyState === 'READY' && item.target === 'production' && item.readySubstate !== 'ROLLING'
          && (item.readySubstate === 'PROMOTED'
            || (item.readySubstate === 'STAGED' && !observed.normalized.domainsAssigned)),
        'OTHER_PRODUCTION_PROMOTION_PENDING')
      }
      const next = page.pagination?.next
      insist(!next || Number.isFinite(next) && next > 0 && (!until || next < until), 'PRODUCTION_PAGINATION_INVALID')
      until = next
      insist(!until || count > 0 && count < 100, 'PRODUCTION_DEPLOYMENT_LIST_LIMIT')
    } while (until)
    const run = await read('github', `${repoPath}/actions/runs/${config.runId}`)
    insist(run?.id === Number(config.runId) && run.run_attempt === config.runAttempt && run.name === config.workflowName
      && run.head_sha === config.commit && run.head_branch === config.releaseBranch && run.status === 'in_progress'
      && ['push', 'workflow_dispatch'].includes(run.event) && run.path === config.workflowPath
      && run.repository?.full_name === config.repository, 'RELEASE_RUN_NOT_VERIFIED')
    const workflow = await contents(config.workflowPath, config.commit)
    insist(workflow !== null && createHash('sha256').update(workflow).digest('hex') === config.workflowDigest
      && workflow.includes('group: cis3610-production-release') && workflow.includes('cancel-in-progress: false'), 'SERIALIZED_WORKFLOW_NOT_VERIFIED')
    return { projectId: config.projectId, productionBranch: config.productionBranch,
      independentPromotionBlocked: true, releaseLockHeld: true, checkedAt: now(),
      barrier: 'project-ignore-exit-zero-with-no-production-config-override',
      runId: Number(config.runId), runAttempt: config.runAttempt }
  }
  return { project, deployment, currentProduction, controls }
}

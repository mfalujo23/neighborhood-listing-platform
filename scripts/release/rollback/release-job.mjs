import { releaseWithRollback, validPassingSmoke } from './rollback-gate.mjs'

export function verifyEvidence({ manifest, measured, summary }) {
  if (!manifest || manifest.digest !== measured.digest || JSON.stringify(manifest.files) !== JSON.stringify(measured.files)
    || JSON.stringify(manifest.workflows) !== JSON.stringify(measured.workflows) || summary?.passed !== true
    || summary.sourceDigest !== measured.digest || summary.failureDemonstrationsRequested !== true
    || summary.localOnly !== true || !Array.isArray(summary.results) || summary.results.length !== 6) throw new Error('VERIFICATION_ARTIFACT_MISMATCH')
  const expected = [
    ['scripts/release/core-flow.mjs', 0, undefined], ['scripts/release/accessibility.mjs', 0, undefined],
    ['scripts/release/smoke.mjs', 0, undefined], ['scripts/release/accessibility.mjs', 1, 'A11Y_GATE_FAILED'],
    ['scripts/release/smoke.mjs', 1, 'SMOKE_FAILED'], ['scripts/release/core-flow.mjs', 1, 'BOOKING_PERSISTENCE_FAILED'],
  ]
  if (!expected.every(([path, exit, error], i) => summary.results[i]?.command.startsWith('node ' + path + ' ')
    && summary.results[i].expectedExit === exit && summary.results[i].actualExit === exit
    && summary.results[i].blockingError === error)) throw new Error('VERIFICATION_RESULTS_INVALID')
}

/** Only the API-verified staged origin receives a fresh, narrowly trusted workload token. */
export function stagedFetch({ stagedOrigin, oidcToken, fetchImpl = fetch }) {
  const allowed = new URL(stagedOrigin)
  if (allowed.protocol !== 'https:' || !/^[a-z0-9][a-z0-9-]*\.vercel\.app$/.test(allowed.hostname)
    || allowed.pathname !== '/' || allowed.search || allowed.hash || allowed.port || allowed.username || allowed.password) throw new Error('STAGED_ORIGIN_INVALID')
  return (url, options = {}) => {
    const request = new URL(url)
    if (request.origin !== allowed.origin || !['/api/health', '/api/listings', '/api/services'].includes(request.pathname)
      || request.search || request.hash || request.username || request.password) throw new Error('STAGED_REQUEST_INVALID')
    return fetchImpl(request, { ...options, method: 'GET', redirect: 'error',
      ...(oidcToken ? { headers: { 'x-vercel-trusted-oidc-idp-token': oidcToken } } : {}) })
  }
}

export async function runReleaseJob({ mode, config, previous, sourceDigest }, io) {
  if (!['stage-only', 'release', 'rollback-drill'].includes(mode)) throw new Error('RELEASE_MODE_INVALID')
  await io.controls()
  const before = await io.currentProduction()
  if (before.id !== previous.id || before.projectId !== config.projectId || before.commit !== previous.commit || !before.ready) throw new Error('BASELINE_CHANGED')
  if (mode !== 'stage-only' && !validPassingSmoke(await io.smoke({ base: config.productionOrigin,
    commit: previous.commit, digest: previous.sourceDigest }), previous)) throw new Error('BASELINE_NOT_VERIFIED')
  const staged = await io.stage({ commit: config.commit, drillOrigin: mode === 'rollback-drill' ? config.productionOrigin : undefined })
  const candidate = await io.deployment(new URL(staged.url).hostname)
  if (candidate.projectId !== config.projectId || candidate.commit !== config.commit || !candidate.ready
    || candidate.domainsAssigned !== false || candidate.target !== 'production' || candidate.url !== staged.url) throw new Error('STAGED_DEPLOYMENT_INVALID')
  candidate.sourceDigest = sourceDigest
  await io.controls() // Confirm the local-only CLI override did not change persistent project settings.
  const after = await io.currentProduction()
  if (after.id !== previous.id || after.commit !== previous.commit) throw new Error('STAGING_CHANGED_PRODUCTION')
  if (mode === 'stage-only') {
    const smoke = await io.smoke({ base: candidate.url, commit: candidate.commit, digest: sourceDigest })
    if (!validPassingSmoke(smoke, candidate)) throw new Error('STAGED_SMOKE_FAILED')
    return { candidateState: 'staged-only', exitCode: 0, candidateId: candidate.id, candidateUrl: candidate.url,
      candidateCommit: candidate.commit, sourceDigest, previousId: previous.id, productionChanged: false,
      hostedRollbackVerified: false, databaseRollbackPerformed: false }
  }
  const result = await releaseWithRollback({ config: { ...config, expectedSmokeFailure: mode === 'rollback-drill' }, previous, candidate }, io)
  return { ...result, mode, candidateCommit: candidate.commit, sourceDigest,
    hostedRollbackVerified: result.candidateState === 'failed' && result.recovery === 'verified' && result.reason === 'CANDIDATE_SMOKE_FAILED' }
}

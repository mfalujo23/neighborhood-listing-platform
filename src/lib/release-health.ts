type HealthSource = { commit?: string; platformCommit?: string; sourceDigest: string; drillOrigin?: string }

/** The optional drill affects only this deployment's production-origin liveness response. */
export function releaseHealth(url: string, source: HealthSource) {
  const commit = source.commit || source.platformCommit || 'local'
  const valid = commit === 'local' || /^[a-f0-9]{40}$/.test(commit)
  const conflict = source.commit && source.platformCommit && source.commit !== source.platformCommit
  let drill = false
  if (source.drillOrigin) {
    try {
      const origin = new URL(source.drillOrigin)
      drill = origin.protocol === 'https:' && origin.origin === source.drillOrigin && new URL(url).origin === origin.origin
    } catch { /* Invalid drill configuration never turns ordinary traffic into a failure. */ }
  }
  const failed = !valid || Boolean(conflict) || drill
  return { status: failed ? 503 : 200, body: { status: failed ? 'unavailable' : 'ok', level: 'liveness', commit,
    sourceDigest: source.sourceDigest } }
}

/** GitHub's job-scoped OIDC endpoint. The returned token stays in process memory. */
export async function workloadToken({ requestUrl, requestToken, audience, fetchImpl = fetch }) {
  let target
  try { target = new URL(requestUrl) } catch { throw new Error('OIDC_REQUEST_CONTEXT_INVALID') }
  if (target.protocol !== 'https:' || !target.hostname.endsWith('.actions.githubusercontent.com') || target.port
    || target.username || target.password || target.hash || !requestToken || audience !== 'https://github.com/mfalujo23') throw new Error('OIDC_REQUEST_CONTEXT_INVALID')
  target.searchParams.set('audience', audience)
  try {
    const response = await fetchImpl(target, { method: 'GET', redirect: 'error', cache: 'no-store', signal: AbortSignal.timeout(10000),
      headers: { Authorization: 'Bearer ' + requestToken } })
    if (response.status !== 200) throw new Error('OIDC_STATUS')
    const result = await response.json()
    if (typeof result.value !== 'string' || !/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(result.value) || result.value.length > 20000) throw new Error('OIDC_SHAPE')
    return result.value
  } catch { throw new Error('WORKLOAD_IDENTITY_UNAVAILABLE') }
}

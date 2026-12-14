import source from '../../../../config/release-source.json'

export const dynamic = 'force-dynamic'

export function GET() {
  const configured = process.env.VERCEL_GIT_COMMIT_SHA
  const commit = configured && /^[0-9a-f]{40}$/i.test(configured) ? configured : 'local'
  return Response.json({ status: 'ok', level: 'liveness', commit, sourceDigest: source.digest }, {
    headers: { 'Cache-Control': 'no-store' },
  })
}

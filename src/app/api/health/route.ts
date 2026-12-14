import source from '../../../../config/release-source.json'
import { releaseHealth } from '../../../lib/release-health'

export const dynamic = 'force-dynamic'

export function GET(request: Request) {
  const result = releaseHealth(request.url, {
    commit: process.env.RELEASE_COMMIT_SHA,
    platformCommit: process.env.VERCEL_GIT_COMMIT_SHA,
    sourceDigest: source.digest,
    drillOrigin: process.env.RELEASE_ROLLBACK_DRILL_ORIGIN,
  })
  return Response.json(result.body, { status: result.status, headers: { 'Cache-Control': 'no-store' } })
}

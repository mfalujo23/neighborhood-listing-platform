import fs from 'node:fs'
import path from 'node:path'
import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import SponsorPlacement from '../src/components/SponsorPlacement'
import { AUDIT_SPONSOR_CANDIDATES, AUDIT_SPONSOR_CONTEXT, SPONSOR_PROPERTY_DEMOS } from '../src/lib/sponsorFixtures'
import { traceSponsorSelection } from '../src/lib/sponsorMatcher'
import { createCoarseImpression, handleSponsorRedirect, sponsorRedirectPath } from '../src/lib/sponsorRuntime'
import { validateSponsorDestination } from '../src/lib/sponsorUrl'

async function main() {
  const directory = path.resolve('docs/mfalujo23/evidence')
  fs.mkdirSync(directory, { recursive: true })
  const sponsor = AUDIT_SPONSOR_CANDIDATES[2]
  const propertyId = '60000000-0000-4000-8000-000000000001'
  const publicSponsor = { id: sponsor.id, business_name: sponsor.name, destination_url: sponsor.destinationUrl }
  const request = () => new Request(`http://localhost${sponsorRedirectPath(sponsor.id, propertyId, '90032', 'sidebar')}`)
  const serialize = async (response: Response) => ({ status: response.status, headers: Object.fromEntries(response.headers), body: await response.text() })
  const evidence = {
    generatedAt: new Date().toISOString(), scope: 'Actual local pure-function/Web Response/static-render execution. No Next HTTP server, cloud, sponsor site, or database called by this script.',
    fixtureProvenance: 'Teacher supplied A/B/C/D tier, distance, impressions, approval status and active dates for ZIP 90032. Fixed date, concrete dates, UUIDs, radius, placement and example.com URLs are explicitly chosen fictional fixture details.',
    audit: traceSponsorSelection(AUDIT_SPONSOR_CONTEXT, AUDIT_SPONSOR_CANDIDATES),
    properties: SPONSOR_PROPERTY_DEMOS.map((demo) => ({ property: demo.property, ...traceSponsorSelection(demo.context, demo.candidates) })),
    validUrl: validateSponsorDestination('https://example.com/approved'),
    unsafeUrl: validateSponsorDestination('javascript:alert(1)'),
    validStoredRedirect: await serialize(await handleSponsorRedirect(request(), async () => publicSponsor)),
    unsafeStoredRedirect: await serialize(await handleSponsorRedirect(request(), async () => ({ ...publicSponsor, destination_url: 'javascript:alert(1)' }))),
    noLongerEligible: await serialize(await handleSponsorRedirect(request(), async () => null)),
    coarseImpression: createCoarseImpression({ sponsorId: sponsor.id, placement: 'sidebar', pageContext: 'home' }, () => new Date('2026-10-24T12:00:00Z')),
    externalNetworkRequests: 0,
  }
  fs.writeFileSync(path.join(directory, 'lab6-actual-results.json'), JSON.stringify(evidence, null, 2) + '\n')
  const cards = evidence.properties.map(({ context, selected }, index) => {
    const sponsor = selected && { id: selected.id, business_name: selected.name, destination_url: selected.destinationUrl }
    const markup = renderToStaticMarkup(React.createElement(SponsorPlacement, {
      propertyId: `60000000-0000-4000-8000-00000000000${index + 1}`,
      targetZip: context.zipCode,
      sponsor,
    }))
    return `<section><h2>ZIP ${context.zipCode}</h2>
${markup}</section>`
  })
  const html = [
    '<!doctype html><html lang="en"><head><meta charset="utf-8">',
    '<meta name="viewport" content="width=device-width,initial-scale=1">',
    '<title>Contextual Sponsor Matching Engine</title><style>body{color:black;background:white}a{color:inherit}</style></head>',
    '<body><h1>Contextual Sponsor Matching Engine</h1><p>Michael Falujo</p>',
    ...cards,
    '</body></html>',
  ].join('\n')
  fs.writeFileSync(path.join(directory, 'lab6-disclosure-markup.html'), html + '\n')
  const read = (file: string) => fs.readFileSync(file, 'utf8').trim()
  const sql = read('supabase/migrations/20261118000500_eligible_sponsors.sql')
  const query = sql.slice(sql.indexOf('create or replace function public.eligible_sponsors_for_property'), sql.indexOf('revoke all on function public.eligible_sponsors_for_property')).trim()
  const auditText = [
    '# Sponsor Eligibility & Selection Engine Audit',
    '', 'Michael Falujo',
    '', '## Database query',
    '', 'The property and campaign need approval. Both active flags and the placement must match. The date range includes both endpoints. The property ZIP must match the request. A sponsor qualifies by matching the first five ZIP digits or by distance within its radius.',
    '', '```sql', query, '```',
    '', '## ZIP 90032',
    '', 'Sponsor C wins. D is pending, so its Platinum tier is excluded. Gold sponsors C and B rank above Silver sponsor A. C is closer at 0.8 miles than B at 1.2 miles. Fewer impressions only break ties at the same tier and distance. Sponsor ID breaks the final tie. With no eligible sponsor, the page shows an unpaid house message.',
    '', '[Three property results](lab6-decision-note.md#three-properties) and [selection trace](evidence/lab6-actual-results.json).',
    '', '## URL validation',
    '', '```ts', read('src/lib/sponsorUrl.ts'), '```',
    '', 'Valid input `https://example.com/approved`', '', '```json', JSON.stringify(evidence.validUrl, null, 2), '```',
    '', 'Unsafe input `javascript:alert(1)` returned HTTP 502. The client received this response body.',
    '', '```json', JSON.stringify(JSON.parse(evidence.unsafeStoredRedirect.body), null, 2), '```',
    '', '## Disclosure',
    '', 'The visible paragraph says “Sponsored — paid local partner”. The card uses `aria-labelledby` and the link uses `aria-describedby` to reference it. The link’s `aria-label` announces the sponsorship, business and new tab.',
    '', '```tsx', read('src/components/SponsorPlacement.tsx'), '```',
    '', '[Rendered cards](evidence/lab6-disclosure-markup.html)', '',
  ].join('\n')
  fs.writeFileSync(path.resolve('docs/mfalujo23/lab6-audit.md'), auditText)
  console.log(JSON.stringify({ selected: evidence.audit.selected?.name, eligibleOrder: evidence.audit.rankedEligibleIds, cases: evidence.properties.map((item) => item.selected?.id ?? 'house'), unsafeClientStatus: evidence.unsafeStoredRedirect.status, externalNetworkRequests: 0 }))
}
void main().catch((error: unknown) => { console.error(error); process.exitCode = 1 })

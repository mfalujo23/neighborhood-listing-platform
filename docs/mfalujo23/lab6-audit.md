# Sponsor Eligibility & Selection Engine Audit

Michael Falujo

## Database query

The property and campaign need approval. Both active flags and the placement must match. The date range includes both endpoints. The property ZIP must match the request. A sponsor qualifies by matching the first five ZIP digits or by distance within its radius.

```sql
create or replace function public.eligible_sponsors_for_property(
  p_property_id uuid, p_zip text, p_placement text default 'sidebar'
) returns table (
  id text, business_name text, destination_url text, status text,
  is_active boolean, placement text, start_date date, end_date date,
  target_zip_codes text[], coverage_radius_miles numeric, tier text,
  impression_count bigint, distance_miles numeric
) language sql stable security definer
set search_path = pg_catalog, public, pg_temp
as $$
  select s.id::text, coalesce(nullif(s.business_name, ''), nullif(s.company_name, ''), nullif(s.name, ''), 'Local partner'),
    s.destination_url, s.status, s.is_active, s.placement, s.start_date,
    s.end_date, s.target_zip_codes, s.coverage_radius_miles, s.tier,
    s.impression_count::bigint, links.distance_miles
  from public.properties p
  join lateral (
    select ps.sponsor_id, min(ps.distance_miles) as distance_miles
    from public.property_sponsors ps
    where ps.property_id = p.id and ps.distance_miles >= 0
    group by ps.sponsor_id
  ) links on true
  join public.sponsors s on s.id = links.sponsor_id
  where p.id = p_property_id and p.approved = true
    and p_zip ~ '^[0-9]{5}(-[0-9]{4})?$'
    and left(p.zip_code, 5) = left(p_zip, 5)
    and p_placement ~ '^[a-z][a-z0-9_-]{0,79}$'
    and s.status = 'APPROVED' and s.approved = true
    and s.is_active = true and s.active = true
    and s.placement = p_placement
    and CURRENT_DATE between s.start_date and s.end_date
    and s.tier in ('Platinum', 'Gold', 'Silver')
    and s.impression_count >= 0 and s.coverage_radius_miles >= 0
    and s.target_zip_codes is not null and s.destination_url is not null
    and not exists (select 1 from unnest(s.target_zip_codes) z
      where z is null or z !~ '^[0-9]{5}(-[0-9]{4})?$')
    and (exists (select 1 from unnest(s.target_zip_codes) z
      where left(z, 5) = left(p_zip, 5))
      or links.distance_miles <= s.coverage_radius_miles)
  order by case s.tier when 'Platinum' then 3 when 'Gold' then 2 else 1 end desc,
    links.distance_miles asc, s.impression_count asc, s.id::text asc;
$$;
```

## ZIP 90032

Sponsor C wins. D is pending, so its Platinum tier is excluded. Gold sponsors C and B rank above Silver sponsor A. C is closer at 0.8 miles than B at 1.2 miles. Fewer impressions only break ties at the same tier and distance. Sponsor ID breaks the final tie. With no eligible sponsor, the page shows an unpaid house message.

[Three property results](lab6-decision-note.md#three-properties) and [selection trace](evidence/lab6-actual-results.json).

## URL validation

```ts
import { isIP } from 'node:net'
import { z } from 'zod'

const blockedSuffixes = [
  '.localhost',
  '.local',
  '.internal',
  '.lan',
  '.home',
  '.corp',
  '.test',
  '.invalid',
  '.example',
  '.onion',
]

export const SponsorDestinationUrlSchema = z
  .string()
  .trim()
  .url()
  .superRefine((value, ctx) => {
    let url: URL

    try {
      url = new URL(value)
    } catch {
      ctx.addIssue({
        code: 'custom',
        message: 'Destination must be a public HTTPS URL.',
      })
      return
    }

    const hostname = url.hostname.replace(/^\[|\]$/g, '').toLowerCase()

    const isLocalOrReservedHost =
      hostname === 'localhost' ||
      hostname.endsWith('.localhost') ||
      blockedSuffixes.some((suffix) => hostname.endsWith(suffix)) ||
      !hostname.includes('.') ||
      hostname.endsWith('.')

    if (
      url.protocol !== 'https:' ||
      url.username !== '' ||
      url.password !== '' ||
      url.port !== '' ||
      isIP(hostname) !== 0 ||
      isLocalOrReservedHost
    ) {
      ctx.addIssue({
        code: 'custom',
        message: 'Destination must be a public HTTPS URL.',
      })
    }
  })

export function validateSponsorDestination(input: unknown) {
  const result = SponsorDestinationUrlSchema.safeParse(input)
  if (!result.success) {
    return {
      success: false as const,
      error: {
        code: 'UNSAFE_SPONSOR_URL',
        message: 'Destination must be a public HTTPS URL.',
        issues: result.error.issues.map((issue) => ({ path: issue.path, message: issue.message })),
      },
    }
  }
  return { success: true as const, url: new URL(result.data).href }
}
```

Valid input `https://example.com/approved`

```json
{
  "success": true,
  "url": "https://example.com/approved"
}
```

Unsafe input `javascript:alert(1)` returned HTTP 502. The client received this response body.

```json
{
  "error": {
    "code": "UNSAFE_SPONSOR_URL",
    "message": "Destination must be a public HTTPS URL.",
    "issues": [
      {
        "path": [],
        "message": "Destination must be a public HTTPS URL."
      }
    ]
  }
}
```

## Disclosure

The visible paragraph says “Sponsored — paid local partner”. The card uses `aria-labelledby` and the link uses `aria-describedby` to reference it. The link’s `aria-label` announces the sponsorship, business and new tab.

```tsx
import React from 'react'
import Link from 'next/link'
import { HOUSE_FALLBACK_SPONSOR } from '../lib/sponsorMatcher'
import { sponsorRedirectPath, type PublicSponsor } from '../lib/sponsorRuntime'

export interface SponsorPlacementProps {
  propertyId: string
  targetZip: string
  placement?: string
  sponsor: PublicSponsor | null
}

export default function SponsorPlacement({ propertyId, targetZip, placement = 'sidebar', sponsor }: SponsorPlacementProps) {
  const disclosureId = `sponsor-disclosure-${propertyId}-${placement}`
  return (
    <aside aria-labelledby={disclosureId} className="border border-stone-300 rounded-lg p-4 bg-stone-50 shadow-sm">
      <p id={disclosureId} className="text-sm font-semibold text-stone-800">
        {sponsor ? 'Sponsored — paid local partner' : HOUSE_FALLBACK_SPONSOR.disclosure}
      </p>
      <h3 className="text-lg font-medium text-stone-900 mt-1">{sponsor?.business_name ?? HOUSE_FALLBACK_SPONSOR.name}</h3>
      {sponsor ? (
        <a
          href={sponsorRedirectPath(sponsor.id, propertyId, targetZip, placement)}
          aria-describedby={disclosureId}
          aria-label={`Sponsored partner: visit ${sponsor.business_name} (opens a new tab)`}
          target="_blank" rel="sponsored noopener noreferrer"
          className="mt-3 inline-block underline text-stone-900 focus-visible:outline-2 focus-visible:outline-offset-4"
        >Visit sponsored partner</a>
      ) : (
        <Link href={HOUSE_FALLBACK_SPONSOR.destinationUrl} aria-describedby={disclosureId}
          className="mt-3 inline-block underline text-stone-900 focus-visible:outline-2 focus-visible:outline-offset-4">
          Browse fictional demo listings
        </Link>
      )}
    </aside>
  )
}
```

[Rendered cards](evidence/lab6-disclosure-markup.html)

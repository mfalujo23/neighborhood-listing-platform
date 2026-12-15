import { useState } from 'react';
import { type Sponsor } from '../../../shared/types';
import { safeExternalUrl } from '../api';

export function SponsorBanner({ sponsor }: { sponsor: Sponsor }) {
  const [imageFailed, setImageFailed] = useState(false);
  const target = safeExternalUrl(sponsor.targetUrl);
  return <aside aria-label="Sponsored Content" className="sponsor-banner">
    {!imageFailed && <img src={sponsor.logoUrl} alt={sponsor.logoAlt} width="64" height="64" onError={() => setImageFailed(true)} />}
    <div><p className="eyebrow">Sponsored · Classroom example</p><h2>{sponsor.businessName}</h2><p>{sponsor.headline}</p>
      <p className="muted">Professor-provided sample copy. This is not a verified offer.</p></div>
    {target && <a href={target} target="_blank" rel="noopener noreferrer" className="button secondary"
      aria-label={`${sponsor.ctaText}: ${sponsor.businessName} (opens in a new tab)`}>{sponsor.ctaText} <span aria-hidden="true">↗</span></a>}
  </aside>;
}

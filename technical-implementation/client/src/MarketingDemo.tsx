import { useCallback, useEffect, useRef, useState } from 'react';
import { type Property, type Sponsor } from '../../shared/types';
import { featuredProperties, headerHeadlineAllowed, sampleAgentNames, sampleFeaturedIds, type ContactRecord } from '../../shared/marketing';
import { defaultFilters, getMarketingContact, getProperties, getSponsor, readFilters, syncFilters, type Filters } from './api';
import { PropertyCard } from './components/PropertyCard';
import { PropertyDetails } from './components/PropertyDetails';
import { SearchFilters } from './components/SearchFilters';
import { SponsorBanner } from './components/SponsorBanner';

function AgentContact({ propertyId }: { propertyId: string }) {
  const [intent, setIntent] = useState<string | null>(null);
  const [contact, setContact] = useState<ContactRecord | null>(null);
  const [error, setError] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (!intent) return;
    const controller = new AbortController();
    void getMarketingContact(propertyId, controller.signal).then(value => {
      if (!controller.signal.aborted) setContact(value);
    }).catch(() => { if (!controller.signal.aborted) setError(true); });
    return () => controller.abort();
  }, [intent, propertyId]);
  useEffect(() => { if (intent) heading.current?.focus(); }, [intent]);
  return <section className="agent-contact" aria-label="Listing agent contact">
    <h3>Sample listing agent</h3>
    {!intent ? <div className="contact-actions">
      <button type="button" onClick={() => setIntent('Schedule tour')}>Schedule tour</button>
      <button type="button" className="secondary" onClick={() => setIntent('Message agent')}>Message agent</button>
    </div> : <div>
      <h3 ref={heading} tabIndex={-1}>{intent}</h3>
      <p role="status">{error ? 'No verified contact route is available.' : !contact ? 'Checking the listing contact…' : ''}</p>
      {contact && <><p>{contact.agentName}</p><p>This opens a local sample agent page. No message or tour request is sent.</p>
        <a className="button secondary" href={contact.destination}>Open sample agent page</a></>}
    </div>}
  </section>;
}

export function MarketingDemo() {
  const [draft, setDraft] = useState<Filters>(readFilters);
  const [filters, setFilters] = useState<Filters>(readFilters);
  const [properties, setProperties] = useState<Property[]>([]);
  const [sponsor, setSponsor] = useState<Sponsor | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [sponsorError, setSponsorError] = useState(false);
  const [revision, setRevision] = useState(0);
  const [selected, setSelected] = useState<{ property: Property; trigger: HTMLElement } | null>(null);
  const [detailError, setDetailError] = useState(false);
  const [detailLoading, setDetailLoading] = useState(false);
  const [favorites, setFavorites] = useState<string[]>([]);
  const [duration, setDuration] = useState<number | null>(null);
  const started = useRef<number | null>(null);
  const close = useCallback(() => {
    if (window.location.hash.startsWith('#property-')) window.history.replaceState(null, '', window.location.pathname + window.location.search);
    setSelected(null); setDetailError(false); setDetailLoading(false);
  }, []);
  const ranked = featuredProperties(properties, sampleFeaturedIds);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true); setError(false);
    void getProperties(filters, controller.signal).then(rows => {
      if (!controller.signal.aborted) setProperties(rows);
    }).catch(() => { if (!controller.signal.aborted) { setProperties([]); setError(true); } })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [filters, revision]);
  useEffect(() => {
    let request: AbortController | undefined;
    function syncDetails() {
      request?.abort(); setDetailError(false); setDetailLoading(false);
      if (!window.location.hash.startsWith('#property-')) { setSelected(null); return; }
      if (loading) return;
      let id: string;
      try { id = decodeURIComponent(window.location.hash.slice('#property-'.length)); }
      catch { setSelected(null); setDetailError(true); return; }
      const show = (property: Property | undefined) => {
        const trigger = document.getElementById(`property-link-${id}`) || document.getElementById('main-content');
        setSelected(current => property && trigger ? current?.property.id === id ? current : { property, trigger } : null);
        setDetailError(!property);
        setDetailLoading(false);
      };
      const matching = properties.find(property => property.id === id);
      if (matching) { show(matching); return; }
      setSelected(current => current?.property.id === id ? current : null);
      setDetailLoading(true);
      const controller = new AbortController(); request = controller;
      const requestedHash = window.location.hash;
      const current = () => !controller.signal.aborted && window.location.hash === requestedHash;
      void getProperties(defaultFilters, controller.signal).then(rows => { if (current()) show(rows.find(property => property.id === id)); })
        .catch(() => { if (current()) { setSelected(null); setDetailError(true); setDetailLoading(false); } });
    }
    syncDetails();
    window.addEventListener('hashchange', syncDetails); window.addEventListener('popstate', syncDetails);
    return () => { request?.abort(); window.removeEventListener('hashchange', syncDetails); window.removeEventListener('popstate', syncDetails); };
  }, [properties, loading]);
  useEffect(() => {
    const controller = new AbortController();
    void getSponsor(controller.signal).then(value => {
      if (!controller.signal.aborted) {
        setSponsor(value && headerHeadlineAllowed(value.headline) ? value : null);
        setSponsorError(!!value && !headerHeadlineAllowed(value.headline));
      }
    }).catch(() => { if (!controller.signal.aborted) setSponsorError(true); });
    return () => controller.abort();
  }, []);
  useEffect(() => {
    if (loading || started.current === null) return;
    const frame = requestAnimationFrame(() => {
      if (!error && started.current !== null) setDuration(Math.round((performance.now() - started.current) * 10) / 10);
      started.current = null;
    });
    return () => cancelAnimationFrame(frame);
  }, [loading, error, properties]);

  function search(next: Filters) {
    setDuration(null); started.current = performance.now(); syncFilters(next);
    setFilters({ ...next }); setRevision(value => value + 1);
  }
  const agentId = window.location.pathname.startsWith('/marketing-demo/agent/')
    ? window.location.pathname.slice('/marketing-demo/agent/'.length) : null;
  if (agentId !== null) return <main className="page-shell"><h1>Sample agent page</h1>
    {Object.hasOwn(sampleAgentNames, agentId) ? <><h2>{sampleAgentNames[agentId]}</h2><p>The listing opens its assigned local demo contact route.</p>
      <p>No real agent is represented. No message, appointment or payment was created.</p></> : <p>This sample agent is unavailable.</p>}
    <a href="/marketing-demo">Return to the marketing demo</a></main>;

  return <>
    <div {...(selected ? { inert: '' } : {})} aria-hidden={selected ? true : undefined}>
      <a href="#main-content" className="skip-link">Skip to main content</a>
      <main id="main-content" tabIndex={-1} className="page-shell">
        <header className="page-header"><h1>Marketing placement demo</h1>
          <p>Classroom sample. These listings, sponsor offers and contact routes are not real commercial placements.</p>
          <a href="/">Property search</a></header>
        {(detailError || detailLoading) && <div><p role="status">{detailLoading ? 'Loading property details…' : 'This property is unavailable.'}</p>
          <button type="button" onClick={() => { close(); document.getElementById('main-content')?.focus(); }}>Clear property link</button></div>}
        <SearchFilters value={draft} onChange={setDraft} onSubmit={() => search(draft)}
          onReset={() => { setDraft(defaultFilters); search(defaultFilters); }} />
        {sponsor && <SponsorBanner sponsor={sponsor} />}
        {sponsorError && <p role="status">The sample sponsor is unavailable.</p>}
        <h2 id="marketing-results">Matching properties</h2>
        <p role="status" aria-live="polite">{loading ? 'Loading properties…' : error ? 'Properties are temporarily unavailable.' : `${properties.length} properties. Up to three matching listings have sample featured placement.`}</p>
        {error && <button type="button" onClick={() => search(filters)}>Retry properties</button>}
        {duration !== null && <p className="muted" data-filter-duration={duration}>Last filter response: {duration} ms on this device. Includes the request and next rendered frame.</p>}
        <section aria-labelledby="marketing-results" aria-busy={loading} className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
          {!loading && !error && ranked.properties.map(property => <PropertyCard key={property.id} property={property}
            featured={ranked.featuredIds.has(property.id)} favorite={favorites.includes(property.id)}
            onToggle={id => setFavorites(values => values.includes(id) ? values.filter(value => value !== id) : [...values, id])}
            onOpen={(value, trigger) => {
              window.history.pushState(null, '', `${window.location.pathname}${window.location.search}#property-${encodeURIComponent(value.id)}`);
              setSelected({ property: value, trigger });
            }} />)}
        </section>
        {!loading && !error && properties.length === 0 && <p>No properties match these filters.</p>}
      </main>
    </div>
    {selected && <PropertyDetails property={selected.property} onClose={close} trigger={selected.trigger}>
      {sponsor && <section aria-label="Exclusive sample financing placement"><h3>Property detail sponsor</h3><SponsorBanner sponsor={sponsor} /></section>}
      <AgentContact key={selected.property.id} propertyId={selected.property.id} />
    </PropertyDetails>}
  </>;
}

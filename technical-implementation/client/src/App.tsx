import { useCallback, useEffect, useRef, useState } from 'react';
import { type Property, type Sponsor } from '../../shared/types';
import { defaultFilters, getProperties, getSponsor, readFilters, syncFilters, type Filters } from './api';
import { SearchFilters } from './components/SearchFilters';
import { PropertyCard } from './components/PropertyCard';
import { PropertyDetails } from './components/PropertyDetails';
import { SponsorBanner } from './components/SponsorBanner';

const favoriteKey = 'real-estate-favorites';

function readFavorites(): string[] {
  try {
    const data: unknown = JSON.parse(localStorage.getItem(favoriteKey) || '[]');
    return Array.isArray(data) && data.every((item) => typeof item === 'string') ? data : [];
  } catch { return []; }
}

function sameFilters(left: Filters, right: Filters) {
  return left.minPrice === right.minPrice && left.propertyType === right.propertyType;
}

export function App() {
  const [draft, setDraft] = useState<Filters>(readFilters);
  const [filters, setFilters] = useState<Filters>(readFilters);
  const [properties, setProperties] = useState<Property[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [retry, setRetry] = useState(0);
  const [sponsor, setSponsor] = useState<Sponsor | null>(null);
  const [sponsorState, setSponsorState] = useState<'loading' | 'ready' | 'error'>('loading');
  const sponsorStatus = useRef<HTMLParagraphElement>(null);
  const resultsHeading = useRef<HTMLHeadingElement>(null);
  const [sponsorRetry, setSponsorRetry] = useState(0);
  const [favorites, setFavorites] = useState<string[]>(readFavorites);
  const [sessionOnly, setSessionOnly] = useState(false);
  const [detailMessage, setDetailMessage] = useState('');
  const [selected, setSelected] = useState<{ property: Property; trigger: HTMLElement } | null>(null);
  const timer = useRef<number>();
  const closeDetails = useCallback(() => {
    if (window.location.hash.startsWith('#property-')) {
      window.history.replaceState(null, '', window.location.pathname + window.location.search);
    }
    setDetailMessage('');
    setSelected(null);
  }, []);

  useEffect(() => {
    let controller: AbortController | undefined;
    function syncDetails() {
      controller?.abort();
      setDetailMessage('');
      let id: string | null = null;
      if (window.location.hash.startsWith('#property-')) {
        try { id = decodeURIComponent(window.location.hash.slice('#property-'.length)); }
        catch { id = null; }
      }
      if (!id) { setSelected(null); return; }
      const requestedId = id;
      const show = (property: Property | undefined) => {
        const trigger = document.getElementById(`property-link-${requestedId}`) || document.getElementById('main-content');
        setSelected((current) => !property ? null : current?.property.id === requestedId ? current
          : property && trigger ? { property, trigger } : null);
      };
      if (loading) return;
      const property = properties.find((item) => item.id === requestedId);
      if (property) { show(property); return; }
      // A shared detail link must still resolve when its listing is outside the current filters.
      const request = new AbortController();
      controller = request;
      const current = () => !request.signal.aborted
        && window.location.hash === `#property-${encodeURIComponent(requestedId)}`;
      setDetailMessage('Loading property details…');
      void getProperties(defaultFilters, request.signal).then((data) => {
        if (!current()) return;
        const detail = data.find((item) => item.id === requestedId);
        show(detail);
        setDetailMessage(detail ? '' : 'This property is unavailable.');
      }).catch(() => {
        if (current()) setDetailMessage('Property details are temporarily unavailable.');
      });
    }
    syncDetails();
    window.addEventListener('popstate', syncDetails);
    window.addEventListener('hashchange', syncDetails);
    return () => {
      controller?.abort();
      window.removeEventListener('popstate', syncDetails);
      window.removeEventListener('hashchange', syncDetails);
    };
  }, [properties, loading]);

  function apply(value: Filters) {
    window.clearTimeout(timer.current);
    syncFilters(value);
    setFilters((previous) => sameFilters(previous, value) ? previous : value);
  }

  function change(value: Filters) {
    setDraft(value);
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => apply(value), 300);
  }

  useEffect(() => {
    const pop = () => {
      window.clearTimeout(timer.current);
      const value = readFilters();
      setDraft(value);
      setFilters((previous) => sameFilters(previous, value) ? previous : value);
    };
    window.addEventListener('popstate', pop);
    return () => { window.clearTimeout(timer.current); window.removeEventListener('popstate', pop); };
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError(false);
    setProperties([]);
    syncFilters(filters);
    void getProperties(filters, controller.signal).then((data) => {
      if (!controller.signal.aborted) setProperties(data);
    }).catch(() => {
      if (!controller.signal.aborted) setError(true);
    }).finally(() => {
      if (!controller.signal.aborted) setLoading(false);
    });
    return () => controller.abort();
  }, [filters, retry]);

  useEffect(() => {
    const controller = new AbortController();
    if (sponsorRetry > 0) sponsorStatus.current?.focus();
    void getSponsor(controller.signal).then((data) => {
      if (controller.signal.aborted) return;
      setSponsor(data);
      setSponsorState('ready');
    }).catch(() => {
      if (!controller.signal.aborted) setSponsorState('error');
    });
    return () => controller.abort();
  }, [sponsorRetry]);

  useEffect(() => {
    try { localStorage.setItem(favoriteKey, JSON.stringify(favorites)); setSessionOnly(false); }
    catch { setSessionOnly(true); }
  }, [favorites]);

  function toggleFavorite(id: string) {
    setFavorites((previous) => previous.includes(id) ? previous.filter((item) => item !== id) : [...previous, id]);
  }

  const sponsorError = sponsorState === 'error';
  const sponsorMessage = sponsorError ? 'Sponsor information is temporarily unavailable.'
    : sponsorRetry === 0 ? ''
    : sponsorState === 'loading' ? 'Loading sponsor…'
    : sponsor ? 'Sponsor information restored.' : 'No sponsor available.';

  const status = loading ? 'Loading properties…' : error ? ''
    : `Showing ${properties.length} ${properties.length === 1 ? 'property' : 'properties'} matching your filters.`;

  return <>
    <div {...(selected ? { inert: '' } : {})} aria-hidden={selected ? true : undefined}>
      <a href="#main-content" className="skip-link">Skip to main content</a>
      <main id="main-content" className="page-shell" tabIndex={-1}>
        <header className="page-header"><h1>Featured Real Estate</h1>
          <p>Explore properties and neighborhood sponsors.</p>
          <p className="muted">Classroom demonstration using the professor’s sample records. Listings and offers are not verified.</p>
        </header>
        {detailMessage && <div><p role="status">{detailMessage}</p>
          <button type="button" className="secondary" onClick={() => { closeDetails(); document.getElementById('main-content')?.focus(); }}>Clear property link</button></div>}
        <SearchFilters value={draft} onChange={change} onSubmit={() => apply(draft)}
          onReset={() => { setDraft(defaultFilters); apply(defaultFilters); }} />
        <div className={sponsorError ? 'error-panel' : undefined}>
          <p ref={sponsorStatus} tabIndex={-1} role="status" aria-label="Sponsor status" aria-atomic="true">{sponsorMessage}</p>
          {sponsorError && <button type="button" className="secondary" onClick={() => {
            setSponsorState('loading');
            setSponsorRetry((value) => value + 1);
          }}>Retry sponsor</button>}
        </div>
        {sponsor && <SponsorBanner key={sponsor.id} sponsor={sponsor} />}
        <h2 ref={resultsHeading} tabIndex={-1} id="results-title" className="results-heading">Properties</h2>
        <p role="status" aria-live="polite" aria-atomic="true" className="results-status">{status}</p>
        <p role="status" aria-label="Favorites status" aria-atomic="true" className="muted">{sessionOnly ? 'Favorites are saved for this visit only because browser storage is unavailable.' : ''}</p>
        {error && <section aria-labelledby="property-error-title" className="error-panel"><div role="alert">
          <h2 id="property-error-title">Service Temporarily Unavailable</h2>
          <p>We could not load properties. Check your connection and try again.</p></div>
          <button type="button" onClick={() => {
            resultsHeading.current?.focus();
            setRetry((value) => value + 1);
          }}>Retry Connection</button></section>}
        {!loading && !error && properties.length === 0 && <div className="empty-panel"><p>No properties match these filters.</p></div>}
        <section aria-labelledby="results-title" aria-busy={loading} className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
          {!loading && !error && properties.map((property) => <PropertyCard key={property.id} property={property}
            favorite={favorites.includes(property.id)} onToggle={toggleFavorite}
            onOpen={(value, trigger) => {
              window.history.pushState(null, '', `#property-${encodeURIComponent(value.id)}`);
              setDetailMessage('');
              setSelected({ property: value, trigger });
            }} />)}
        </section>
      </main>
    </div>
    {selected && <PropertyDetails property={selected.property} trigger={selected.trigger} onClose={closeDetails} />}
  </>;
}

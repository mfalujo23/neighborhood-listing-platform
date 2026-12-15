import { isProperty, isSponsor, type Property, type Sponsor } from '../../shared/types';
import { validatedContact, type ContactRecord } from '../../shared/marketing';

const base = (import.meta.env.VITE_API_BASE_URL || '/api').replace(/\/$/, '');

export interface Filters {
  minPrice: string;
  propertyType: 'all' | Property['propertyType'];
}

export const defaultFilters: Filters = { minPrice: '0', propertyType: 'all' };
export const priceChoices = ['0', '500000', '750000', '1000000'] as const;

export function readFilters(): Filters {
  const params = new URLSearchParams(window.location.search);
  const minPrice = params.get('minPrice') || '0';
  const propertyType = params.get('propertyType') || 'all';
  return {
    minPrice: priceChoices.some((price) => price === minPrice) ? minPrice : '0',
    propertyType: ['single-family', 'condo', 'townhouse'].includes(propertyType)
      ? propertyType as Property['propertyType'] : 'all',
  };
}

export function syncFilters(filters: Filters): void {
  const url = new URL(window.location.href);
  for (const [key, value] of Object.entries(filters)) {
    if (value === '0' || value === 'all') url.searchParams.delete(key);
    else url.searchParams.set(key, value);
  }
  window.history.replaceState(null, '', `${url.pathname}${url.search}${url.hash}`);
}

async function request(path: string, signal: AbortSignal): Promise<{ ok: boolean; status: number; data: unknown }> {
  const controller = new AbortController();
  const abort = () => controller.abort();
  signal.addEventListener('abort', abort, { once: true });
  if (signal.aborted) abort();
  const timeout = window.setTimeout(abort, 8000);
  try {
    const response = await fetch(`${base}${path}`, { signal: controller.signal, headers: { Accept: 'application/json' } });
    return { ok: response.ok, status: response.status, data: response.ok ? await response.json() : null };
  } finally {
    window.clearTimeout(timeout);
    signal.removeEventListener('abort', abort);
  }
}

export async function getProperties(filters: Filters, signal: AbortSignal): Promise<Property[]> {
  const params = new URLSearchParams({ minPrice: filters.minPrice, propertyType: filters.propertyType });
  const response = await request(`/properties?${params}`, signal);
  if (!response.ok) throw new Error('Property request failed.');
  const data = response.data;
  if (!Array.isArray(data) || !data.every(isProperty)
    || new Set(data.map((item) => item.id)).size !== data.length) {
    throw new Error('Invalid property response.');
  }
  return data;
}

export async function getSponsor(signal: AbortSignal): Promise<Sponsor | null> {
  const response = await request('/sponsors', signal);
  if (response.status === 404) return null;
  if (!response.ok) throw new Error('Sponsor request failed.');
  const data = response.data;
  if (!isSponsor(data)) throw new Error('Invalid sponsor response.');
  return data;
}

export async function getMarketingContact(propertyId: string, signal: AbortSignal): Promise<ContactRecord> {
  const response = await request(`/marketing/contact/${encodeURIComponent(propertyId)}`, signal);
  if (!response.ok || typeof response.data !== 'object' || response.data === null) throw new Error('Contact unavailable.');
  const data = response.data as ContactRecord;
  if (typeof data.agentName !== 'string' || typeof data.destination !== 'string' || typeof data.agentId !== 'string') {
    throw new Error('Invalid contact response.');
  }
  const contact = validatedContact(data, propertyId, 'classroom-demo');
  if (!contact) throw new Error('No verified contact route.');
  return contact;
}

export function safeExternalUrl(value: string): string | null {
  try {
    const url = new URL(value);
    return ['https:', 'http:'].includes(url.protocol) ? url.href : null;
  } catch { return null; }
}

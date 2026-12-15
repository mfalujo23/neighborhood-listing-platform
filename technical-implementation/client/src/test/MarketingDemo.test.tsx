import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { MarketingDemo } from '../MarketingDemo';
import { sampleContact } from '../../../shared/marketing';
import { type Property, type Sponsor } from '../../../shared/types';

const api = vi.hoisted(() => ({ properties: vi.fn(), sponsor: vi.fn(), contact: vi.fn() }));
vi.mock('../api', async () => {
  const original = await vi.importActual<typeof import('../api')>('../api');
  return { ...original, getProperties: api.properties, getSponsor: api.sponsor, getMarketingContact: api.contact };
});
const properties: Property[] = [
  { id: 'prop-101', title: 'Pasadena sample', price: 1250000, bedrooms: 3, bathrooms: 2, squareFeet: 2100,
    address: { street: '1428 Elm Avenue', city: 'Pasadena', state: 'CA', zipCode: '91104' }, imageUrl: 'https://example.test/one.jpg', imageAlt: 'Sample house', propertyType: 'single-family' },
  { id: 'prop-102', title: 'Los Angeles sample', price: 789000, bedrooms: 1, bathrooms: 1, squareFeet: 950,
    address: { street: '400 South Spring St', city: 'Los Angeles', state: 'CA', zipCode: '90013' }, imageUrl: 'https://example.test/two.jpg', imageAlt: 'Sample loft', propertyType: 'condo' },
  { id: 'prop-103', title: 'Long Beach sample', price: 915000, bedrooms: 4, bathrooms: 3, squareFeet: 2450,
    address: { street: '2214 Raymond Avenue', city: 'Long Beach', state: 'CA', zipCode: '90806' }, imageUrl: 'https://example.test/three.jpg', imageAlt: 'Sample home', propertyType: 'single-family' },
];
const sponsor: Sponsor = { id: 'sample-sponsor', businessName: 'Sample Financing', headline: 'See the sample financing placement',
  ctaText: 'View sample offer', targetUrl: 'https://example.com/rates', logoUrl: 'https://example.test/logo.svg', logoAlt: 'Sample logo' };
beforeEach(() => {
  window.history.replaceState(null, '', '/marketing-demo');
  vi.clearAllMocks();
  api.properties.mockImplementation(async filters => properties.filter(property => property.price >= Number(filters.minPrice)
    && (filters.propertyType === 'all' || property.propertyType === filters.propertyType)));
  api.sponsor.mockResolvedValue(sponsor);
  api.contact.mockImplementation(async id => sampleContact(id));
});

describe('marketing placement demo', () => {
  it('places the header sponsor below filters and preserves filtering before featured ranking', async () => {
    const user = userEvent.setup(); render(<MarketingDemo />);
    await screen.findByRole('link', { name: 'Pasadena sample' });
    expect(screen.getAllByText('Featured · Sample placement')).toHaveLength(3);
    const search = screen.getByRole('search');
    const banner = screen.getByRole('complementary', { name: 'Sponsored Content' });
    expect(search.compareDocumentPosition(banner) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    await user.selectOptions(screen.getByLabelText('Min Price'), '1000000');
    await user.click(screen.getByRole('button', { name: 'Search properties' }));
    await waitFor(() => expect(screen.getAllByRole('article')).toHaveLength(1));
    expect(screen.queryByRole('link', { name: 'Los Angeles sample' })).not.toBeInTheDocument();
    expect(screen.getAllByText('Featured · Sample placement')).toHaveLength(1);
    await screen.findByText(/Last filter response:/);
    await user.click(screen.getByRole('button', { name: 'Reset filters' }));
    await waitFor(() => expect(screen.getAllByRole('article')).toHaveLength(3));
  });

  it('shows one detail placement and a listing-bound contact route inside the keyboard dialog', async () => {
    const user = userEvent.setup(); render(<MarketingDemo />);
    const link = await screen.findByRole('link', { name: 'Pasadena sample' });
    await user.click(link);
    const dialog = screen.getByRole('dialog');
    expect(within(dialog).getAllByRole('complementary')).toHaveLength(1);
    expect(within(dialog).getByRole('heading', { name: 'Pasadena sample' })).toHaveFocus();
    await user.click(within(dialog).getByRole('button', { name: 'Schedule tour' }));
    expect(within(dialog).getByRole('heading', { name: 'Schedule tour' })).toHaveFocus();
    const destination = await within(dialog).findByRole('link', { name: 'Open sample agent page' });
    expect(destination).toHaveAttribute('href', '/marketing-demo/agent/pasadena-agent');
    expect(api.contact.mock.calls[0][0]).toBe('prop-101');
    expect(within(dialog).getByText(/No message or tour request is sent/)).toBeInTheDocument();
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(link).toHaveFocus();
  });

  it('does not expose a contact link after a rejected verification request', async () => {
    api.contact.mockRejectedValue(new Error('unverified'));
    const user = userEvent.setup(); render(<MarketingDemo />);
    await user.click(await screen.findByRole('link', { name: 'Pasadena sample' }));
    await user.click(screen.getByRole('button', { name: 'Message agent' }));
    await screen.findByText('No verified contact route is available.');
    expect(screen.queryByRole('link', { name: 'Open sample agent page' })).not.toBeInTheDocument();
  });

  it('resolves a shared details link outside the current filters and preserves the filter when closed', async () => {
    window.history.replaceState(null, '', '/marketing-demo?minPrice=1000000#property-prop-102');
    const user = userEvent.setup(); render(<MarketingDemo />);
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByRole('heading', { name: 'Los Angeles sample' })).toHaveFocus();
    await user.click(within(dialog).getByRole('button', { name: 'Close property details' }));
    expect(window.location.search).toBe('?minPrice=1000000');
    expect(window.location.hash).toBe('');
    expect(screen.getByRole('main')).toHaveFocus();
    expect(screen.getAllByRole('article')).toHaveLength(1);
  });

  it('clears an old contact while a different listing resolves and ignores the result after closing', async () => {
    window.history.replaceState(null, '', '/marketing-demo?minPrice=1000000');
    const user = userEvent.setup(); render(<MarketingDemo />);
    await user.click(await screen.findByRole('link', { name: 'Pasadena sample' }));
    await user.click(screen.getByRole('button', { name: 'Message agent' }));
    await screen.findByRole('link', { name: 'Open sample agent page' });
    let resolveRows: (value: Property[]) => void = () => undefined;
    api.properties.mockImplementationOnce(() => new Promise<Property[]>(resolve => { resolveRows = resolve; }));
    act(() => {
      window.history.pushState(null, '', '/marketing-demo?minPrice=1000000#property-prop-102');
      window.dispatchEvent(new HashChangeEvent('hashchange'));
    });
    await screen.findByText('Loading property details…');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Open sample agent page' })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Clear property link' }));
    await act(async () => { resolveRows(properties); });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(window.location.hash).toBe('');
  });

  it('treats inherited object names as unavailable agent routes', () => {
    window.history.replaceState(null, '', '/marketing-demo/agent/__proto__');
    render(<MarketingDemo />);
    expect(screen.getByText('This sample agent is unavailable.')).toBeInTheDocument();
    expect(screen.queryByRole('heading', { level: 2 })).not.toBeInTheDocument();
  });

  it('rejects an over-length header rather than publishing a different offer', async () => {
    api.sponsor.mockResolvedValue({ ...sponsor, headline: 'x'.repeat(61) });
    render(<MarketingDemo />);
    await screen.findByText('The sample sponsor is unavailable.');
    expect(screen.queryByRole('complementary')).not.toBeInTheDocument();
  });

  it('keeps failed filter requests recoverable and records no success timing for the failure', async () => {
    const user = userEvent.setup(); render(<MarketingDemo />);
    await screen.findByRole('link', { name: 'Pasadena sample' });
    api.properties.mockRejectedValueOnce(new Error('offline'));
    fireEvent.submit(screen.getByRole('search'));
    await screen.findByText('Properties are temporarily unavailable.');
    expect(screen.queryByText(/Last filter response:/)).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Retry properties' }));
    await screen.findByRole('link', { name: 'Pasadena sample' });
  });
});

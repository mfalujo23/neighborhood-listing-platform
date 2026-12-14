import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { App } from '../App';
import { type Property, type Sponsor } from '../../../shared/types';

const property: Property = {
  id: 'prop-101', title: 'Mid-Century Modern Villa',
  address: { street: '1428 Elm Avenue', city: 'Pasadena', state: 'CA', zipCode: '91104' },
  price: 1250000, bedrooms: 3, bathrooms: 2, squareFeet: 2100,
  imageUrl: 'https://images.unsplash.com/photo-1600596542815-ffad4c1539a9',
  imageAlt: 'Front view of single-story mid-century home', propertyType: 'single-family',
};
const sponsor: Sponsor = {
  id: 'spon-01', businessName: 'Pacific Coast Mortgage', headline: 'Professor-provided sample headline.',
  ctaText: 'Check Eligibility', targetUrl: 'https://example.com/rates',
  logoUrl: 'https://images.unsplash.com/photo-1554224155-8d04cb21cd6c', logoAlt: 'Sample mortgage logo',
};

function response(data: unknown, status = 200) {
  return Promise.resolve({ ok: status >= 200 && status < 300, status, json: async () => data } as Response);
}

beforeEach(() => {
  vi.unstubAllGlobals();
  localStorage.clear();
  window.history.replaceState(null, '', '/');
});

describe('property search', () => {
  it('shows a loading state, then labeled results and sponsored content', async () => {
    let finish: (value: Response) => void = () => undefined;
    vi.stubGlobal('fetch', vi.fn((url: string) => url.includes('/sponsors') ? response(sponsor)
      : new Promise<Response>((resolve) => { finish = resolve; })));
    render(<App />);
    expect(screen.getByText('Loading properties…')).toBeInTheDocument();
    expect(screen.getByRole('search', { name: 'Property search filters' })).toBeInTheDocument();
    finish(await response([property]));
    expect(await screen.findByRole('heading', { name: property.title })).toBeInTheDocument();
    expect(screen.getByText('Showing 1 property matching your filters.')).toBeInTheDocument();
    expect(screen.getByRole('complementary', { name: 'Sponsored Content' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Check Eligibility: Pacific Coast Mortgage (opens in a new tab)' })).toHaveAttribute('rel', 'noopener noreferrer');
  });

  it('recovers from a rejected request through the keyboard-accessible retry button', async () => {
    const user = userEvent.setup();
    let requests = 0;
    vi.stubGlobal('fetch', vi.fn((url: string) => {
      if (url.includes('/sponsors')) return response(null, 404);
      requests += 1;
      return requests === 1 ? Promise.reject(new Error('offline')) : response([property]);
    }));
    render(<App />);
    expect(await screen.findByRole('alert')).toHaveTextContent('Service Temporarily Unavailable');
    const retry = screen.getByRole('button', { name: 'Retry Connection' });
    retry.focus();
    await user.keyboard('{Enter}');
    expect(await screen.findByRole('heading', { name: property.title })).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('rejects malformed runtime records and duplicate IDs instead of rendering them', async () => {
    const fetcher = vi.fn((url: string) => url.includes('/sponsors') ? response(null, 404) : response([{ ...property, price: 'not a number' }]));
    vi.stubGlobal('fetch', fetcher);
    render(<App />);
    expect(await screen.findByRole('alert')).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: property.title })).not.toBeInTheDocument();
    fetcher.mockImplementation((url: string) => url.includes('/sponsors') ? response(null, 404) : response([property, property]));
    await userEvent.click(screen.getByRole('button', { name: 'Retry Connection' }));
    expect(await screen.findByRole('alert')).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: property.title })).not.toBeInTheDocument();
  });

  it('submits combined filters, updates the URL, announces empty results and resets', async () => {
    const user = userEvent.setup();
    const fetcher = vi.fn((url: string) => {
      if (url.includes('/sponsors')) return response(null, 404);
      return response(url.includes('propertyType=condo') ? [] : [property]);
    });
    vi.stubGlobal('fetch', fetcher);
    render(<App />);
    await screen.findByRole('heading', { name: property.title });
    await user.selectOptions(screen.getByLabelText('Min Price'), '750000');
    await user.selectOptions(screen.getByLabelText('Property Type'), 'condo');
    await user.click(screen.getByRole('button', { name: 'Search properties' }));
    expect(await screen.findByText('No properties match these filters.')).toBeInTheDocument();
    expect(window.location.search).toBe('?minPrice=750000&propertyType=condo');
    expect(fetcher).toHaveBeenCalledWith('/api/properties?minPrice=750000&propertyType=condo', expect.any(Object));
    await user.click(screen.getByRole('button', { name: 'Reset filters' }));
    await screen.findByRole('heading', { name: property.title });
    expect(screen.getByLabelText('Min Price')).toHaveValue('0');
    expect(screen.getByLabelText('Property Type')).toHaveValue('all');
    expect(window.location.search).toBe('');
  });

  it('debounces changes before sending the query', async () => {
    const fetcher = vi.fn((url: string) => url.includes('/sponsors') ? response(null, 404) : response([property]));
    vi.stubGlobal('fetch', fetcher);
    render(<App />);
    await screen.findByRole('heading', { name: property.title });
    fireEvent.change(screen.getByLabelText('Min Price'), { target: { value: '500000' } });
    fireEvent.change(screen.getByLabelText('Min Price'), { target: { value: '1000000' } });
    expect(fetcher.mock.calls.filter(([url]) => url.includes('/properties'))).toHaveLength(1);
    await waitFor(() => expect(window.location.search).toContain('minPrice=1000000'));
    expect(fetcher.mock.calls.filter(([url]) => url.includes('/properties'))).toHaveLength(2);
    expect(fetcher.mock.calls.some(([url]) => url.includes('minPrice=500000'))).toBe(false);
  });

  it('opens details by keyboard at the heading, traps focus and restores the originating link', async () => {
    const user = userEvent.setup();
    vi.stubGlobal('fetch', vi.fn((url: string) => url.includes('/sponsors') ? response(null, 404) : response([property])));
    render(<App />);
    const title = await screen.findByRole('link', { name: property.title });
    expect(title).toHaveAttribute('aria-haspopup', 'dialog');
    title.focus();
    await user.keyboard('{Enter}');
    const dialog = screen.getByRole('dialog', { name: property.title });
    const close = within(dialog).getByRole('button', { name: 'Close property details' });
    expect(within(dialog).getByRole('heading', { name: property.title })).toHaveFocus();
    await user.tab();
    expect(close).toHaveFocus();
    await user.tab({ shift: true });
    expect(close).toHaveFocus();
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(title).toHaveFocus();
  });

  it('keeps favorites independent from details and persists keyboard toggles with a consistent label', async () => {
    const user = userEvent.setup();
    vi.stubGlobal('fetch', vi.fn((url: string) => url.includes('/sponsors') ? response(null, 404) : response([property])));
    const view = render(<App />);
    const favorite = await screen.findByRole('button', { name: 'Save 1428 Elm Avenue to favorites' });
    favorite.focus();
    await user.keyboard(' ');
    expect(favorite).toHaveAttribute('aria-pressed', 'true');
    expect(favorite).toHaveTextContent(/\bSave$/);
    expect(favorite).toHaveAccessibleName('Save 1428 Elm Avenue to favorites');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(JSON.parse(localStorage.getItem('real-estate-favorites') || '[]')).toEqual(['prop-101']);
    view.unmount();
    render(<App />);
    expect(await screen.findByRole('button', { name: 'Save 1428 Elm Avenue to favorites' })).toHaveAttribute('aria-pressed', 'true');
  });

  it('keeps in-memory favorites when local storage is unavailable', async () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('disabled'); });
    vi.stubGlobal('fetch', vi.fn((url: string) => url.includes('/sponsors') ? response(null, 404) : response([property])));
    render(<App />);
    const favorite = await screen.findByRole('button', { name: 'Save 1428 Elm Avenue to favorites' });
    await userEvent.click(favorite);
    expect(favorite).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByText(/Favorites are saved for this visit only/)).toBeInTheDocument();
  });

  it('keeps the required image description and adds an unavailable-photo description', async () => {
    vi.stubGlobal('fetch', vi.fn((url: string) => url.includes('/sponsors') ? response(null, 404) : response([property])));
    render(<App />);
    const image = await screen.findByRole('img', { name: property.imageAlt });
    fireEvent.error(image);
    expect(screen.getByRole('img', { name: property.imageAlt })).toHaveAccessibleDescription('Property Photo Unavailable');
    expect(image).toHaveAttribute('src', expect.stringMatching(/^data:image\/svg\+xml,/));
  });
});

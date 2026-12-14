import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { App } from '../App';
import { SearchFilters } from '../components/SearchFilters';
import { defaultFilters } from '../api';
import { type Property, type Sponsor } from '../../../shared/types';

const property: Property = {
  id: 'prop-101', title: 'Mid-Century Modern Villa',
  address: { street: '1428 Elm Avenue', city: 'Pasadena', state: 'CA', zipCode: '91104' },
  price: 1250000, bedrooms: 3, bathrooms: 2, squareFeet: 2100,
  imageUrl: 'https://example.com/property.jpg', imageAlt: 'Sample house', propertyType: 'single-family',
};
const sponsor: Sponsor = {
  id: 'spon-01', businessName: 'Pacific Coast Mortgage', headline: 'Sample headline.',
  ctaText: 'Check Eligibility', targetUrl: 'https://example.com/rates',
  logoUrl: 'https://example.com/calculator.jpg', logoAlt: 'Hand using a calculator.',
};
const response = (data: unknown, status = 200) => Promise.resolve({
  ok: status >= 200 && status < 300, status, json: async () => data,
} as Response);

beforeEach(() => {
  vi.unstubAllGlobals();
  localStorage.clear();
  window.history.replaceState(null, '', '/');
});

describe('accessibility review regressions', () => {
  it('handles Tab and Escape even when focus leaves the dialog', async () => {
    const user = userEvent.setup();
    vi.stubGlobal('fetch', vi.fn((url: string) => url.includes('/sponsors') ? response(null, 404) : response([property])));
    render(<App />);
    const trigger = await screen.findByRole('button', { name: property.title });
    await user.click(trigger);
    const dialog = screen.getByRole('dialog', { name: property.title });
    const heading = within(dialog).getByRole('heading', { name: property.title });
    expect(heading).toHaveFocus();
    heading.blur();
    expect(document.body).toHaveFocus();
    await user.tab();
    const close = within(dialog).getByRole('button', { name: 'Close property details' });
    expect(close).toHaveFocus();
    close.blur();
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(trigger).toHaveFocus();
  });

  it('keeps debounced filters consistent and returns to main if the original trigger is removed', async () => {
    const user = userEvent.setup();
    vi.stubGlobal('fetch', vi.fn((url: string) => url.includes('/sponsors') ? response(null, 404)
      : response(url.includes('minPrice=1000000') ? [] : [property])));
    render(<App />);
    const trigger = await screen.findByRole('button', { name: property.title });
    fireEvent.change(screen.getByLabelText('Min Price'), { target: { value: '1000000' } });
    fireEvent.click(trigger);
    await waitFor(() => expect(trigger.isConnected).toBe(false));
    const dialog = screen.getByRole('dialog', { name: property.title });
    expect(within(dialog).getByRole('heading', { name: property.title })).toHaveFocus();
    await user.keyboard('{Escape}');
    expect(document.getElementById('main-content')).toHaveFocus();
    expect(screen.getByLabelText('Min Price')).toHaveValue('1000000');
    expect(window.location.search).toBe('?minPrice=1000000');
    expect(screen.getByText('No properties match these filters.')).toBeInTheDocument();
  });

  it('keeps the sponsor status container through failure and recovery', async () => {
    const user = userEvent.setup();
    let sponsorAttempts = 0;
    vi.stubGlobal('fetch', vi.fn((url: string) => {
      if (!url.includes('/sponsors')) return response([property]);
      sponsorAttempts += 1;
      return sponsorAttempts === 1 ? Promise.reject(new Error('offline')) : response(sponsor);
    }));
    render(<App />);
    const status = screen.getByRole('status', { name: 'Sponsor status' });
    await waitFor(() => expect(status).toHaveTextContent('Sponsor information is temporarily unavailable.'));
    await user.click(screen.getByRole('button', { name: 'Retry sponsor' }));
    await screen.findByRole('complementary', { name: 'Sponsored Content' });
    expect(screen.getByRole('status', { name: 'Sponsor status' })).toBe(status);
    expect(status).toBeEmptyDOMElement();
  });

  it('keeps the favorites status container through storage failure and recovery', async () => {
    const user = userEvent.setup();
    const storage = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('disabled'); });
    vi.stubGlobal('fetch', vi.fn((url: string) => url.includes('/sponsors') ? response(null, 404) : response([property])));
    render(<App />);
    const status = screen.getByRole('status', { name: 'Favorites status' });
    expect(status).toHaveTextContent('Favorites are saved for this visit only');
    storage.mockRestore();
    await user.click(await screen.findByRole('button', { name: 'Save 1428 Elm Avenue to favorites' }));
    expect(screen.getByRole('status', { name: 'Favorites status' })).toBe(status);
    expect(status).toBeEmptyDOMElement();
  });

  it('announces a property failure once and keeps retry outside the alert', async () => {
    vi.stubGlobal('fetch', vi.fn((url: string) => url.includes('/sponsors') ? response(null, 404) : response({}, 503)));
    render(<App />);
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Service Temporarily Unavailable');
    expect(within(alert).queryByRole('button')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Retry Connection' })).toBeInTheDocument();
    for (const status of screen.getAllByRole('status')) expect(status).toBeEmptyDOMElement();
  });

  it('resets through one callback without scheduling an extra draft change', async () => {
    const onReset = vi.fn();
    const onChange = vi.fn();
    render(<SearchFilters value={defaultFilters} onReset={onReset} onChange={onChange} onSubmit={vi.fn()} />);
    await userEvent.click(screen.getByRole('button', { name: 'Reset filters' }));
    expect(onReset).toHaveBeenCalledOnce();
    expect(onChange).not.toHaveBeenCalled();
  });
});

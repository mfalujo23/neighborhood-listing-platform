import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { App } from '../App';
import { PropertyCard } from '../components/PropertyCard';
import { type Property } from '../../../shared/types';

const property: Property = {
  id: 'prop-101', title: 'Mid-Century Modern Villa',
  address: { street: '1428 Elm Avenue', city: 'Pasadena', state: 'CA', zipCode: '91104' },
  price: 1250000, bedrooms: 3, bathrooms: 2, squareFeet: 2100,
  imageUrl: 'https://example.com/property.jpg', imageAlt: 'Front view of the sample home', propertyType: 'single-family',
};
const response = (data: unknown, status = 200) => Promise.resolve({
  ok: status >= 200 && status < 300, status, json: async () => data,
} as Response);

beforeEach(() => {
  vi.unstubAllGlobals();
  localStorage.clear();
  window.history.replaceState(null, '', '/');
});

describe('client failure recovery with mocked HTTP', () => {
  it('keeps the header and filters through a later 503, then restores cards with keyboard retry', async () => {
    const user = userEvent.setup();
    let offline = false;
    vi.stubGlobal('fetch', vi.fn((url: string) => {
      if (url.includes('/sponsors')) return response(null, 404);
      return offline ? response({ error: 'unavailable' }, 503) : response([property]);
    }));
    render(<App />);
    await screen.findByRole('heading', { name: property.title });
    offline = true;
    await user.selectOptions(screen.getByLabelText('Min Price'), '1000000');
    await user.click(screen.getByRole('button', { name: 'Search properties' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Service Temporarily Unavailable');
    expect(screen.getByRole('heading', { name: 'Featured Real Estate', level: 1 })).toBeInTheDocument();
    expect(screen.getByRole('search', { name: 'Property search filters' })).toBeInTheDocument();
    expect(screen.getByLabelText('Min Price')).toHaveValue('1000000');
    expect(screen.queryByRole('heading', { name: property.title })).not.toBeInTheDocument();
    offline = false;
    const retry = screen.getByRole('button', { name: 'Retry Connection' });
    retry.focus();
    await user.keyboard('{Enter}');
    expect(await screen.findByRole('heading', { name: property.title })).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(screen.getByLabelText('Min Price')).toHaveValue('1000000');
    expect(window.location.search).toBe('?minPrice=1000000');
  });

  it('retains the original alt, SVG failure message and wrapper, then recovers after the URL is repaired', () => {
    const props = { favorite: false, onToggle: vi.fn(), onOpen: vi.fn() };
    const view = render(<PropertyCard property={property} {...props} />);
    const original = screen.getByRole('img', { name: property.imageAlt });
    const wrapper = original.parentElement;
    fireEvent.error(original);
    const fallback = screen.getByRole('img', { name: property.imageAlt });
    expect(fallback).toHaveAttribute('alt', property.imageAlt);
    expect(fallback).toHaveAccessibleDescription('Property Photo Unavailable');
    expect(decodeURIComponent(fallback.getAttribute('src') || '')).toContain('Property Photo Unavailable</text>');
    expect(fallback).toHaveAttribute('width', '800');
    expect(fallback).toHaveAttribute('height', '450');
    expect(fallback.parentElement).toBe(wrapper);
    fireEvent.error(fallback);
    expect(screen.getByRole('img', { name: property.imageAlt })).toBe(fallback);
    expect(screen.getByRole('heading', { name: property.title })).toBeInTheDocument();
    view.rerender(<PropertyCard property={{ ...property, imageUrl: 'https://example.com/repaired.jpg' }} {...props} />);
    const repaired = screen.getByRole('img', { name: property.imageAlt });
    expect(repaired.tagName).toBe('IMG');
    expect(repaired).toHaveAttribute('src', 'https://example.com/repaired.jpg');
    expect(repaired).not.toHaveAttribute('aria-describedby');
    expect(repaired.parentElement).toBe(wrapper);
  });
});

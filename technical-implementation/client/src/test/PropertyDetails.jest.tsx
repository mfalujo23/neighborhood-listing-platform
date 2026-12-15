import { expect, test } from '@jest/globals';
import '@testing-library/jest-dom/jest-globals';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import type { Property } from '../../../shared/types';
import { PropertyCard } from '../components/PropertyCard';
import { PropertyDetails } from '../components/PropertyDetails';

const home: Property = {
  id: 'prop-101', title: 'Mid-Century Modern Villa',
  address: { street: '1428 Elm Avenue', city: 'Pasadena', state: 'CA', zipCode: '91104' },
  price: 1250000, bedrooms: 3, bathrooms: 2, squareFeet: 2100,
  imageUrl: '/villa.jpg', imageAlt: 'White modern house with a swimming pool', propertyType: 'single-family',
};

function Listing() {
  const [trigger, setTrigger] = useState<HTMLAnchorElement | null>(null);
  const [saved, setSaved] = useState(false);
  return <>
    <PropertyCard property={home} favorite={saved} onToggle={() => setSaved(!saved)}
      onOpen={(_, link) => setTrigger(link)} />
    {trigger && <PropertyDetails property={home} trigger={trigger} onClose={() => setTrigger(null)} />}
  </>;
}

test('Enter opens details, Tab stays inside, and Escape returns to the listing link', async () => {
  const user = userEvent.setup();
  render(<Listing />);
  const link = screen.getByRole('link', { name: home.title });
  await user.tab();
  expect(link).toHaveFocus();
  await user.keyboard('{Enter}');
  const modal = within(screen.getByRole('dialog', { name: home.title }));
  expect(modal.getByRole('heading', { name: home.title })).toHaveFocus();
  const close = modal.getByRole('button', { name: 'Close property details' });
  await user.tab();
  expect(close).toHaveFocus();
  await user.tab();
  expect(close).toHaveFocus();
  await user.tab({ shift: true });
  expect(close).toHaveFocus();
  await user.keyboard('{Escape}');
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  expect(link).toHaveFocus();
});

test('Space saves a favorite independently of the listing link', async () => {
  const user = userEvent.setup();
  render(<Listing />);
  const save = screen.getByRole('button', { name: 'Save 1428 Elm Avenue to favorites', pressed: false });
  await user.tab();
  await user.tab();
  expect(save).toHaveFocus();
  await user.keyboard(' ');
  expect(save).toHaveAttribute('aria-pressed', 'true');
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
});

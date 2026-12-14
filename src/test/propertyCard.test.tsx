// @vitest-environment jsdom
import React from 'react'
import { afterEach, expect, it } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import PropertyCard from '../components/PropertyCard'
import { PropertyCollectionSchema } from '../schemas/property'
import fixtures from '../../data/generated/mfalujo23-synthetic-properties.json'

afterEach(cleanup)
it('keeps the visible favorite action in its accessible name before and after keyboard activation', async () => {
  const user = userEvent.setup()
  const property = PropertyCollectionSchema.parse(fixtures)[0]
  render(<PropertyCard property={property} />)
  const button = screen.getByRole('button', { name: 'Save to favorites: ' + property.street })
  expect(button.getAttribute('aria-label')).toContain(button.textContent)
  expect(button.getAttribute('aria-pressed')).toBe('false')
  button.focus()
  await user.keyboard('{Enter}')
  expect(screen.getByRole('button', { name: 'Saved to favorites: ' + property.street })).toBe(button)
  expect(button.getAttribute('aria-label')).toContain(button.textContent)
  expect(button.getAttribute('aria-pressed')).toBe('true')
  await user.keyboard(' ')
  expect(button.getAttribute('aria-pressed')).toBe('false')
})

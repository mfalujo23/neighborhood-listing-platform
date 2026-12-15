import { type FormEvent } from 'react';
import { priceChoices, type Filters } from '../api';

interface Props {
  value: Filters;
  onChange: (filters: Filters) => void;
  onSubmit: () => void;
  onReset: () => void;
}

export function SearchFilters({ value, onChange, onSubmit, onReset }: Props) {
  function submit(event: FormEvent) { event.preventDefault(); onSubmit(); }
  return (
    <form role="search" aria-label="Property search filters" onSubmit={submit} className="filters">
      <div>
        <label htmlFor="min-price">Min Price</label>
        <select id="min-price" name="minPrice" value={value.minPrice}
          onChange={(event) => onChange({ ...value, minPrice: event.target.value })}>
          {priceChoices.map((price) => <option key={price} value={price}>
            {price === '0' ? 'Any price' : `$${Number(price).toLocaleString('en-US')}`}
          </option>)}
        </select>
      </div>
      <div>
        <label htmlFor="property-type">Property Type</label>
        <select id="property-type" name="propertyType" value={value.propertyType}
          onChange={(event) => onChange({ ...value, propertyType: event.target.value as Filters['propertyType'] })}>
          <option value="all">All types</option><option value="single-family">Single-family</option>
          <option value="condo">Condo</option><option value="townhouse">Townhouse</option>
        </select>
      </div>
      <button type="submit">Search properties</button>
      <button type="button" className="secondary" onClick={onReset}>Reset filters</button>
    </form>
  );
}

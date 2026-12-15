import { useEffect, useId, useState } from 'react';
import { type Property } from '../../../shared/types';

const unavailablePhoto = `data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="800" height="450" viewBox="0 0 800 450"><rect width="800" height="450" fill="#e5e5e5"/><text fill="#171717" font-family="Arial, sans-serif" font-size="32" x="50%" y="50%" text-anchor="middle" dominant-baseline="middle">Property Photo Unavailable</text></svg>')}`;

interface Props {
  property: Property;
  favorite: boolean;
  onToggle: (id: string) => void;
  onOpen: (property: Property, trigger: HTMLAnchorElement) => void;
  featured?: boolean;
}

export function PropertyCard({ property, favorite, onToggle, onOpen, featured = false }: Props) {
  const [imageFailed, setImageFailed] = useState(false);
  const unavailableId = useId();
  useEffect(() => { setImageFailed(false); }, [property.imageUrl]);
  return (
    <article className="property-card">
      <div className="property-image">
        <img src={imageFailed ? unavailablePhoto : property.imageUrl} alt={property.imageAlt}
          aria-describedby={imageFailed ? unavailableId : undefined} loading="lazy" width="800" height="450"
          onError={() => setImageFailed(true)} />
        {imageFailed && <span id={unavailableId} className="sr-only">Property Photo Unavailable</span>}
      </div>
      <div className="card-body">
        {featured && <p className="featured-badge">Featured · Sample placement</p>}
        <header>
          <p className="price">{new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 }).format(property.price)}</p>
          <h3><a id={`property-link-${property.id}`} href={`#property-${encodeURIComponent(property.id)}`}
            className="stretched-link card-title-button" aria-haspopup="dialog"
            onClick={(event) => {
              if (event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
              event.preventDefault();
              onOpen(property, event.currentTarget);
            }}>{property.title}</a></h3>
        </header>
        <p className="property-address">{property.address.street}<br />{property.address.city}, {property.address.state} {property.address.zipCode}</p>
        <ul className="property-facts"><li>{property.bedrooms} beds</li><li>{property.bathrooms} baths</li><li>{property.squareFeet.toLocaleString('en-US')} sqft</li></ul>
        <button type="button" className="favorite secondary" aria-pressed={favorite}
          aria-label={`Save ${property.address.street} to favorites`} onClick={() => onToggle(property.id)}>
          <span aria-hidden="true">{favorite ? '♥' : '♡'}</span> Save
        </button>
      </div>
    </article>
  );
}

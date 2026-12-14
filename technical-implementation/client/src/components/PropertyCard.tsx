import { useEffect, useState } from 'react';
import { type Property } from '../../../shared/types';

interface Props {
  property: Property;
  favorite: boolean;
  onToggle: (id: string) => void;
  onOpen: (property: Property, trigger: HTMLAnchorElement) => void;
}

export function PropertyCard({ property, favorite, onToggle, onOpen }: Props) {
  const [imageFailed, setImageFailed] = useState(false);
  useEffect(() => { setImageFailed(false); }, [property.imageUrl]);
  return (
    <article className="property-card">
      <div className="property-image">
        {imageFailed ? <div className="image-fallback">Property Photo Unavailable</div>
          : <img src={property.imageUrl} alt={property.imageAlt} loading="lazy" width="800" height="450"
            onError={() => setImageFailed(true)} />}
      </div>
      <div className="card-body">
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

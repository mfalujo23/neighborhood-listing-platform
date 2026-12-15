import { useEffect, useRef, type ReactNode } from 'react';
import { type Property } from '../../../shared/types';

export function PropertyDetails({ property, onClose, trigger, children }: {
  property: Property;
  onClose: () => void;
  trigger: HTMLElement;
  children?: ReactNode;
}) {
  const dialog = useRef<HTMLElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    heading.current?.focus();
    const oldOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    function keydown(event: KeyboardEvent) {
      if (event.key === 'Escape') { event.preventDefault(); onClose(); return; }
      if (event.key !== 'Tab') return;
      const controls = dialog.current?.querySelectorAll<HTMLElement>('button:not([disabled]), a[href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])');
      const first = controls?.[0];
      const last = controls?.[controls.length - 1];
      if (!first || !last) { event.preventDefault(); heading.current?.focus(); return; }
      const active = document.activeElement;
      const outside = !dialog.current?.contains(active) || active === heading.current;
      if (event.shiftKey && (outside || active === first)) { event.preventDefault(); last.focus(); }
      else if (!event.shiftKey && (outside || active === last)) { event.preventDefault(); first.focus(); }
    }
    document.addEventListener('keydown', keydown, true);
    return () => {
      document.removeEventListener('keydown', keydown, true);
      document.body.style.overflow = oldOverflow;
      (trigger.isConnected ? trigger : document.getElementById('main-content'))?.focus();
    };
  }, [trigger, onClose]);
  return <div className="dialog-backdrop">
    <section id={`property-${property.id}`} ref={dialog} role="dialog" aria-modal="true" aria-labelledby="details-title" className="details-dialog">
      <h2 ref={heading} id="details-title" tabIndex={-1}>{property.title}</h2>
      <p className="property-address">{property.address.street}<br />{property.address.city}, {property.address.state} {property.address.zipCode}</p>
      <dl><dt>Price</dt><dd>${property.price.toLocaleString('en-US')}</dd><dt>Bedrooms</dt><dd>{property.bedrooms}</dd>
        <dt>Bathrooms</dt><dd>{property.bathrooms}</dd><dt>Area</dt><dd>{property.squareFeet.toLocaleString('en-US')} sqft</dd>
        <dt>Property type</dt><dd>{property.propertyType}</dd></dl>
      <p className="muted">Professor-provided sample listing for classroom testing.</p>
      {children}
      <button type="button" onClick={onClose}>Close property details</button>
    </section>
  </div>;
}

export interface Address {
  street: string;
  city: string;
  state: string;
  zipCode: string;
}
export type PropertyType = 'single-family' | 'condo' | 'townhouse';
export interface Property {
  id: string;
  title: string;
  address: Address;
  price: number;
  bedrooms: number;
  bathrooms: number;
  squareFeet: number;
  imageUrl: string;
  imageAlt: string;
  propertyType: PropertyType;
}
export interface Sponsor {
  id: string;
  businessName: string;
  headline: string;
  ctaText: string;
  targetUrl: string;
  logoUrl: string;
  logoAlt: string;
}
export interface PropertyFilters {
  minPrice: number | null;
  propertyType: PropertyType | 'all';
}

const object = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
const text = (value: unknown): value is string => typeof value === 'string' && value.trim().length > 0;
const number = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value) && value >= 0;
const integer = (value: unknown): value is number => number(value) && Number.isSafeInteger(value);
const httpUrl = (value: unknown): value is string => {
  if (!text(value)) return false;
  try { return ['http:', 'https:'].includes(new URL(value).protocol); } catch { return false; }
};
export function isPropertyType(value: unknown): value is PropertyType {
  return value === 'single-family' || value === 'condo' || value === 'townhouse';
}
export function isProperty(value: unknown): value is Property {
  if (!object(value) || !object(value.address)) return false;
  return ['id', 'title', 'imageAlt'].every(key => text(value[key])) &&
    ['street', 'city', 'state', 'zipCode'].every(key => text((value.address as Record<string, unknown>)[key])) &&
    number(value.price) && integer(value.bedrooms) && number(value.bathrooms) &&
    integer(value.squareFeet) && httpUrl(value.imageUrl) && isPropertyType(value.propertyType);
}
export function isSponsor(value: unknown): value is Sponsor {
  return object(value) && ['id', 'businessName', 'headline', 'ctaText', 'logoAlt'].every(key => text(value[key])) &&
    httpUrl(value.targetUrl) && httpUrl(value.logoUrl);
}

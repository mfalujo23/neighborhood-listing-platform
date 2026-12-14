import express, { type Request, type Response, type NextFunction } from 'express';
import cors from 'cors';
import { isProperty, isPropertyType, isSponsor, type Property, type PropertyFilters, type Sponsor } from '../../shared/types.js';

export interface Database {
  query(text: string, values?: unknown[]): Promise<{ rows: Record<string, unknown>[] }>;
}
function scalar(value: unknown): value is string | undefined {
  return value === undefined || typeof value === 'string';
}
export function parseFilters(query: Record<string, unknown>): PropertyFilters | null {
  if (Object.keys(query).some(key => !['minPrice', 'propertyType'].includes(key))) return null;
  const { minPrice, propertyType } = query;
  if (!scalar(minPrice) || !scalar(propertyType)) return null;
  let price: number | null = null;
  if (minPrice !== undefined && minPrice !== '') {
    if (!/^\d+$/.test(minPrice)) return null;
    price = Number(minPrice);
    if (!Number.isSafeInteger(price) || price > 100_000_000) return null;
  }
  const type = propertyType || 'all';
  if (type !== 'all' && !isPropertyType(type)) return null;
  return { minPrice: price, propertyType: type };
}
function property(row: Record<string, unknown>): Property {
  const result = {
    id: row.id, title: row.title,
    address: { street: row.street, city: row.city, state: row.state, zipCode: row.zip_code },
    price: row.price, bedrooms: row.bedrooms,
    bathrooms: typeof row.bathrooms === 'string' ? Number(row.bathrooms) : row.bathrooms,
    squareFeet: row.square_feet, imageUrl: row.image_url, imageAlt: row.image_alt,
    propertyType: row.property_type,
  };
  if (!isProperty(result)) throw new Error('Invalid property record');
  return result;
}
function sponsor(row: Record<string, unknown>): Sponsor {
  const result = {
    id: row.id, businessName: row.business_name, headline: row.headline,
    ctaText: row.cta_text, targetUrl: row.target_url, logoUrl: row.logo_url, logoAlt: row.logo_alt,
  };
  if (!isSponsor(result)) throw new Error('Invalid sponsor record');
  return result;
}
export function createApp(db: Database, frontendOrigin = 'http://localhost:3000') {
  const app = express();
  app.disable('x-powered-by');
  app.use(cors({ origin: frontendOrigin }));
  app.use(express.json({ limit: '10kb' }));
  app.get('/health', async (_req, res) => {
    try {
      await db.query('SELECT 1');
      res.json({ status: 'healthy', database: 'connected' });
    } catch {
      res.status(503).json({ status: 'unhealthy', database: 'unavailable' });
    }
  });
  app.get('/api/properties', async (req, res) => {
    const filters = parseFilters(req.query);
    if (!filters) { res.status(400).json({ error: 'Invalid property filters.' }); return; }
    const values: unknown[] = [];
    const clauses: string[] = [];
    if (filters.minPrice !== null) { values.push(filters.minPrice); clauses.push(`price >= $${values.length}`); }
    if (filters.propertyType !== 'all') { values.push(filters.propertyType); clauses.push(`property_type = $${values.length}`); }
    const where = clauses.length ? ` WHERE ${clauses.join(' AND ')}` : '';
    const sql = `SELECT id, title, street, city, state, zip_code, price, bedrooms, bathrooms, square_feet, image_url, image_alt, property_type FROM properties${where} ORDER BY id LIMIT 50`;
    try {
      const result = await db.query(sql, values);
      res.json(result.rows.map(property));
    } catch {
      res.status(503).json({ error: 'Property information is temporarily unavailable.' });
    }
  });
  app.get('/api/sponsors', async (_req, res) => {
    try {
      const result = await db.query('SELECT id, business_name, headline, cta_text, target_url, logo_url, logo_alt FROM sponsors ORDER BY id LIMIT 1');
      const row = result.rows[0];
      if (!row) { res.status(404).json({ error: 'No sponsor available.' }); return; }
      res.json(sponsor(row));
    } catch {
      res.status(503).json({ error: 'Sponsor information is temporarily unavailable.' });
    }
  });
  app.use((_req, res) => { res.status(404).json({ error: 'Not found.' }); });
  app.use((error: unknown, _req: Request, res: Response, _next: NextFunction) => {
    const status = typeof error === 'object' && error !== null && 'status' in error ? error.status : 500;
    res.status(status === 413 ? 413 : status === 400 ? 400 : 500).json({ error: status === 413 ? 'Request body is too large.' : status === 400 ? 'Invalid JSON.' : 'Request failed.' });
  });
  return app;
}

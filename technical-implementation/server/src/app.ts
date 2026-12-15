import express, { type Request, type Response, type NextFunction } from 'express';
import cors from 'cors';
import helmet from 'helmet';
import { rateLimit } from 'express-rate-limit';
import { timingSafeEqual } from 'node:crypto';
import { isProperty, isPropertyType, isSponsor, type Property, type PropertyFilters, type Sponsor } from '../../shared/types.js';
import { sampleContact } from '../../shared/marketing.js';

export interface Database {
  query(text: string, values?: unknown[]): Promise<{ rows: Record<string, unknown>[] }>;
}
export interface AppOptions {
  adminKey?: string;
  enqueueSync?: () => Promise<string>;
}
function validAdminKey(provided: string | undefined, expected: string | undefined): boolean {
  if (!provided || !expected || expected.length < 32) return false;
  const left = Buffer.from(provided);
  const right = Buffer.from(expected);
  return left.length === right.length && timingSafeEqual(left, right);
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
export function createApp(db: Database, frontendOrigin = 'http://localhost:3000', options: AppOptions = {}) {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', false);
  app.use(helmet());
  app.use((req, res, next) => {
    const origin = req.get('origin');
    if (origin && origin !== frontendOrigin) { res.status(403).json({ error: 'Origin is not allowed.' }); return; }
    next();
  });
  app.use(cors({ origin: frontendOrigin, methods: ['GET', 'POST'], allowedHeaders: ['Content-Type', 'Authorization'], maxAge: 600 }));
  app.use('/api/', rateLimit({
    windowMs: 15 * 60 * 1000, limit: 100, standardHeaders: true, legacyHeaders: false,
    message: { error: 'Too many requests. Try again later.' },
  }));
  app.use(express.json({ limit: '10kb' }));
  app.post('/api/admin/trigger-sync', rateLimit({
    windowMs: 60 * 60 * 1000, limit: 5, standardHeaders: true, legacyHeaders: false,
    message: { error: 'Too many sync requests. Try again later.' },
  }), async (req, res) => {
    if (!validAdminKey(req.get('x-admin-api-key'), options.adminKey)) {
      res.status(401).json({ error: 'Unauthorized.' }); return;
    }
    if (Object.keys(req.query).length || (req.body !== undefined && (typeof req.body !== 'object' || req.body === null || Array.isArray(req.body) || Object.keys(req.body as object).length))) {
      res.status(400).json({ error: 'Sync does not accept input fields.' }); return;
    }
    if (!options.enqueueSync) { res.status(503).json({ error: 'Sync is unavailable.' }); return; }
    try {
      const jobId = await options.enqueueSync();
      res.status(202).json({ status: 'queued', jobId });
    } catch {
      res.status(503).json({ error: 'Sync is temporarily unavailable.' });
    }
  });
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
    if (!filters) {
      const invalidPrice = req.query.minPrice !== undefined && !parseFilters({ minPrice: req.query.minPrice });
      res.status(400).json({ error: invalidPrice ? 'Invalid minPrice parameter.' : 'Invalid property filters.' });
      return;
    }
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
  app.get('/api/marketing/contact/:propertyId', async (req, res) => {
    res.set('Cache-Control', 'no-store');
    if (Object.keys(req.query).length || !/^prop-\d{3}$/.test(req.params.propertyId)) {
      res.status(400).json({ error: 'Invalid property contact request.' }); return;
    }
    const contact = sampleContact(req.params.propertyId);
    if (!contact) { res.status(404).json({ error: 'No verified contact route is available.' }); return; }
    try {
      const result = await db.query('SELECT id FROM properties WHERE id = $1', [req.params.propertyId]);
      if (result.rows.length !== 1) { res.status(404).json({ error: 'This property is unavailable.' }); return; }
      res.json(contact);
    } catch { res.status(503).json({ error: 'Contact information is temporarily unavailable.' }); }
  });
  app.use((_req, res) => { res.status(404).json({ error: 'Not found.' }); });
  app.use((error: unknown, _req: Request, res: Response, _next: NextFunction) => {
    const status = typeof error === 'object' && error !== null && 'status' in error ? error.status : 500;
    res.status(status === 413 ? 413 : status === 400 ? 400 : 500).json({ error: status === 413 ? 'Request body is too large.' : status === 400 ? 'Invalid JSON.' : 'Request failed.' });
  });
  return app;
}

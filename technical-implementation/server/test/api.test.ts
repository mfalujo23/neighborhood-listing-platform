import assert from 'node:assert/strict';
import { before, after, test } from 'node:test';
import { readFile } from 'node:fs/promises';
import { type AddressInfo } from 'node:net';
import { type Server } from 'node:http';
import { PGlite } from '@electric-sql/pglite';
import { createApp, parseFilters, type Database } from '../src/app.js';
import { isProperty, isSponsor } from '../../shared/types.js';

const sql = await readFile(new URL('../db/init.sql', import.meta.url), 'utf8');
const pg = new PGlite();
let calls = 0;
const db: Database = { query: async (query, values) => { calls++; return pg.query(query, values); } };
let server: Server;
let base: string;
before(async () => {
  await pg.exec(sql);
  server = createApp(db).listen(0, '127.0.0.1');
  await new Promise<void>(resolve => server.once('listening', resolve));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
after(async () => {
  await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
  await pg.close();
});

test('seed SQL preserves the professor records and is repeatable', async () => {
  await pg.exec(sql);
  const records = await pg.query<{ id: string; title: string; price: number }>('SELECT id,title,price FROM properties ORDER BY id');
  assert.deepEqual(records.rows, [
    { id: 'prop-101', title: 'Mid-Century Modern Villa', price: 1250000 },
    { id: 'prop-102', title: 'Downtown High-Rise Loft', price: 789000 },
    { id: 'prop-103', title: 'Craftsman Family Residence', price: 915000 },
  ]);
});
test('database rejects negative price without changing the original record', async () => {
  await assert.rejects(pg.query("UPDATE properties SET price=-1 WHERE id='prop-101'"));
  const result = await pg.query<{ price: number }>("SELECT price FROM properties WHERE id='prop-101'");
  assert.equal(result.rows[0]?.price, 1250000);
});
test('health checks the database and reports the documented shape', async () => {
  const response = await fetch(`${base}/health`);
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { status: 'healthy', database: 'connected' });
});
test('properties endpoint maps all records to the shared runtime contract', async () => {
  const response = await fetch(`${base}/api/properties`);
  const rows: unknown = await response.json();
  assert.equal(response.status, 200);
  assert.ok(Array.isArray(rows) && rows.length === 3 && rows.every(isProperty));
});
test('combined price and property type filters run against actual disposable SQL', async () => {
  const response = await fetch(`${base}/api/properties?minPrice=915000&propertyType=single-family`);
  const rows = await response.json() as { id: string }[];
  assert.equal(response.status, 200);
  assert.deepEqual(rows.map(row => row.id), ['prop-101', 'prop-103']);
});
test('valid no-match filters return an empty collection', async () => {
  const response = await fetch(`${base}/api/properties?minPrice=2000000`);
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), []);
});
test('malformed, duplicate, unknown and injection-like filters fail before any database read', async () => {
  for (const query of ['minPrice=-500', 'minPrice=NaN', 'minPrice=1.5', 'minPrice=1&minPrice=2', 'propertyType=castle', 'propertyType=condo%27%20OR%201%3D1', 'extra=1', 'minPrice=100000001', 'minPrice=0&propertyType=castle']) {
    const before = calls;
    const response = await fetch(`${base}/api/properties?${query}`);
    assert.equal(response.status, 400, query);
    assert.equal(calls, before, query);
    const error = query.startsWith('minPrice=') && query !== 'minPrice=0&propertyType=castle'
      ? 'Invalid minPrice parameter.' : 'Invalid property filters.';
    assert.deepEqual(await response.json(), { error });
  }
});
test('zero minimum and no property type are valid filter values', () => {
  assert.deepEqual(parseFilters({ minPrice: '0', propertyType: 'all' }), { minPrice: 0, propertyType: 'all' });
  assert.deepEqual(parseFilters({}), { minPrice: null, propertyType: 'all' });
});
test('sponsor endpoint preserves the sample headline and shared contract', async () => {
  const response = await fetch(`${base}/api/sponsors`);
  const row: unknown = await response.json();
  assert.equal(response.status, 200);
  assert.ok(isSponsor(row));
  assert.equal(row.businessName, 'Pacific Coast Mortgage');
  assert.equal(row.headline, 'Lock in 30-year fixed rates under 5.8% this week only.');
});
test('outages return safe errors without database details', async () => {
  const unavailable: Database = { query: async () => { throw new Error('private connection detail'); } };
  const failure = createApp(unavailable).listen(0, '127.0.0.1');
  await new Promise<void>(resolve => failure.once('listening', resolve));
  try {
    const origin = `http://127.0.0.1:${(failure.address() as AddressInfo).port}`;
    for (const path of ['/health', '/api/properties', '/api/sponsors']) {
      const response = await fetch(origin + path);
      assert.equal(response.status, 503);
      assert.ok(!(await response.text()).includes('private connection detail'));
    }
  } finally {
    await new Promise<void>(resolve => failure.close(() => resolve()));
  }
});
test('malformed database records are not sent as valid properties', async () => {
  const invalid: Database = { query: async () => ({ rows: [{ id: 'broken' }] }) };
  const failure = createApp(invalid).listen(0, '127.0.0.1');
  await new Promise<void>(resolve => failure.once('listening', resolve));
  try {
    const response = await fetch(`http://127.0.0.1:${(failure.address() as AddressInfo).port}/api/properties`);
    assert.equal(response.status, 503);
  } finally {
    await new Promise<void>(resolve => failure.close(() => resolve()));
  }
});

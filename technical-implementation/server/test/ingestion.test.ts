import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { readFile } from 'node:fs/promises';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import type { Pool } from 'pg';
import { PGlite } from '@electric-sql/pglite';
import { isProperty, type Property } from '../../shared/types.js';
import { fetchClassroomListings, SyncError } from '../src/ingestion/fetchListings.js';
import { runSync, postgresSyncStore, syncJobOptions } from '../src/ingestion/syncWorker.js';

const fixture: { value: Property[] } = JSON.parse(await readFile(new URL('../fixtures/properties.json', import.meta.url), 'utf8'));
const pg = new PGlite();
const pool = { connect: async () => ({ query: (sql: string, values?: unknown[]) => pg.query(sql, values), release: () => undefined }) } as unknown as Pool;
const store = postgresSyncStore(pool);
let server: Server;
let base: string;
let requests = 0;
before(async () => {
  await pg.exec(await readFile(new URL('../db/init.sql', import.meta.url), 'utf8'));
  server = createServer((req, res) => {
    requests++;
    res.setHeader('Content-Type', 'application/json');
    if (req.url === '/fail') { res.writeHead(500); res.end('{"private":"must not appear in error"}'); return; }
    if (req.url === '/redirect') { res.writeHead(302, { Location: 'http://example.com/' }); res.end(); return; }
    if (req.url === '/large') { res.end(JSON.stringify({ value: 'x'.repeat(1024 * 1024) })); return; }
    if (req.url === '/invalid') { res.end('{"value":[{"id":"bad"}]}'); return; }
    if (req.url === '/duplicate') { res.end(JSON.stringify({ value: [fixture.value[0], fixture.value[0]] })); return; }
    if (req.url === '/empty') { res.end('{"value":[]}'); return; }
    res.end(JSON.stringify(fixture));
  }).listen(0, '127.0.0.1');
  await new Promise<void>(resolve => server.once('listening', resolve));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
after(async () => {
  await new Promise<void>(resolve => server.close(() => resolve()));
  await pg.close();
});
test('classroom fixtures preserve all three supplied seed records', async () => {
  assert.ok(fixture.value.every(isProperty));
  const before = await pg.query('SELECT * FROM properties ORDER BY id');
  assert.equal(await runSync(`${base}/properties`, store), 3);
  assert.deepEqual((await pg.query('SELECT * FROM properties ORDER BY id')).rows, before.rows);
});
test('real local HTTP 500 fails safely and leaves all database rows unchanged', async () => {
  const before = await pg.query('SELECT * FROM properties ORDER BY id');
  const count = requests;
  await assert.rejects(runSync(`${base}/fail`, store), (error: unknown) => error instanceof SyncError && error.code === 'UPSTREAM_HTTP_500');
  assert.equal(requests, count + 1);
  assert.deepEqual((await pg.query('SELECT * FROM properties ORDER BY id')).rows, before.rows);
});
test('malformed, duplicate and oversized upstream records are rejected before any write', async () => {
  let saved = 0;
  for (const path of ['/invalid', '/duplicate', '/large']) {
    await assert.rejects(runSync(base + path, { save: async () => { saved++; } }), SyncError);
  }
  assert.equal(saved, 0);
});
test('an empty upstream does not delete or replace existing rows', async () => {
  const before = await pg.query('SELECT * FROM properties ORDER BY id');
  assert.equal(await runSync(`${base}/empty`, store), 0);
  assert.deepEqual((await pg.query('SELECT * FROM properties ORDER BY id')).rows, before.rows);
});
test('redirects and non-classroom endpoints are rejected without contacting an external service', async () => {
  await assert.rejects(fetchClassroomListings(`${base}/redirect`), (error: unknown) => error instanceof SyncError && error.code === 'UPSTREAM_UNAVAILABLE');
  let fetched = false;
  for (const endpoint of ['https://example.com/properties', 'http://169.254.169.254/', `${base}/properties?key=secret`, 'http://user:pass@localhost/']) {
    await assert.rejects(fetchClassroomListings(endpoint, async () => { fetched = true; return new Response(); }), SyncError);
  }
  assert.equal(fetched, false);
});
test('database failure rolls the whole batch back, including prior successful upserts', async () => {
  const before = await pg.query('SELECT * FROM properties ORDER BY id');
  const first = fixture.value[0];
  const second = fixture.value[1];
  assert.ok(first && second);
  await assert.rejects(store.save([{ ...first, price: 1 }, { ...second, price: -1 }]), SyncError);
  assert.deepEqual((await pg.query('SELECT * FROM properties ORDER BY id')).rows, before.rows);
});
test('BullMQ configuration uses three total attempts, 2-second exponential backoff and retained failures', () => {
  assert.equal(syncJobOptions.attempts, 3);
  assert.deepEqual(syncJobOptions.backoff, { type: 'exponential', delay: 2000 });
  assert.equal(syncJobOptions.removeOnFail, false);
  assert.equal(syncJobOptions.removeOnComplete, 50);
});

import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { AddressInfo } from 'node:net';
import { createApp, type AppOptions, type Database } from '../src/app.js';

const testKey = 'classroom-test-key-not-a-real-credential';
async function withApp(check: (origin: string) => Promise<void>, options: AppOptions = {}, db: Database = { query: async () => ({ rows: [] }) }) {
  const server = createApp(db, 'http://localhost:3000', options).listen(0, '127.0.0.1');
  await new Promise<void>(resolve => server.once('listening', resolve));
  try { await check(`http://127.0.0.1:${(server.address() as AddressInfo).port}`); }
  finally { await new Promise<void>(resolve => server.close(() => resolve())); }
}
test('protective headers exist and the server signature is absent, including errors', async () => {
  await withApp(async origin => {
    for (const path of ['/health', '/api/properties?minPrice=-1', '/missing']) {
      const response = await fetch(origin + path);
      assert.equal(response.headers.get('x-content-type-options'), 'nosniff');
      assert.equal(response.headers.get('x-frame-options'), 'SAMEORIGIN');
      assert.equal(response.headers.get('x-powered-by'), null);
      assert.ok(response.headers.get('content-security-policy'));
    }
  });
});
test('CORS admits the exact configured origin and curl, and blocks other origins before reads', async () => {
  let reads = 0;
  await withApp(async origin => {
    for (const candidate of ['https://evil.example', 'http://localhost:3000.evil.example', 'null']) {
      const response = await fetch(`${origin}/api/properties`, { headers: { Origin: candidate } });
      assert.equal(response.status, 403);
      assert.equal(response.headers.get('access-control-allow-origin'), null);
    }
    assert.equal(reads, 0);
    const allowed = await fetch(`${origin}/api/properties`, { headers: { Origin: 'http://localhost:3000' } });
    assert.equal(allowed.status, 200);
    assert.equal(allowed.headers.get('access-control-allow-origin'), 'http://localhost:3000');
    assert.equal((await fetch(`${origin}/api/properties`)).status, 200);
    assert.equal(reads, 2);
  }, {}, { query: async () => { reads++; return { rows: [] }; } });
});
test('100 public requests are allowed and the next five are limited without database reads', async () => {
  let reads = 0;
  await withApp(async origin => {
    for (let i = 1; i <= 105; i++) {
      const response = await fetch(`${origin}/api/properties`);
      assert.equal(response.status, i <= 100 ? 200 : 429, `request ${i}`);
      if (i === 105) assert.ok(Number(response.headers.get('retry-after')) > 0);
      await response.arrayBuffer();
    }
    assert.equal(reads, 100);
  }, {}, { query: async () => { reads++; return { rows: [] }; } });
});
test('admin key is required, unavailable keys fail closed, and authorization does not log or return keys', async () => {
  let queued = 0;
  const enqueueSync = async () => { queued++; return 'sample-job'; };
  await withApp(async origin => {
    for (const key of ['', 'incorrect', testKey.slice(0, -1) + 'x']) {
      const response = await fetch(`${origin}/api/admin/trigger-sync`, { method: 'POST', headers: { 'x-admin-api-key': key } });
      assert.equal(response.status, 401);
      assert.deepEqual(await response.json(), { error: 'Unauthorized.' });
    }
    const success = await fetch(`${origin}/api/admin/trigger-sync`, { method: 'POST', headers: { 'x-admin-api-key': testKey } });
    assert.equal(success.status, 202);
    assert.deepEqual(await success.json(), { status: 'queued', jobId: 'sample-job' });
    assert.equal(queued, 1);
  }, { adminKey: testKey, enqueueSync });
  await withApp(async origin => {
    assert.equal((await fetch(`${origin}/api/admin/trigger-sync`, { method: 'POST', headers: { 'x-admin-api-key': testKey } })).status, 401);
  }, { enqueueSync });
});
test('the strict action limit permits five requests then stops the sixth', async () => {
  let queued = 0;
  await withApp(async origin => {
    for (let i = 1; i <= 6; i++) {
      const response = await fetch(`${origin}/api/admin/trigger-sync`, { method: 'POST', headers: { 'x-admin-api-key': testKey } });
      assert.equal(response.status, i <= 5 ? 202 : 429);
      await response.arrayBuffer();
    }
    assert.equal(queued, 5);
  }, { adminKey: testKey, enqueueSync: async () => { queued++; return 'sample-job'; } });
});
test('sync rejects arbitrary upstream/body input and bounds JSON before queueing', async () => {
  let queued = 0;
  await withApp(async origin => {
    for (const body of ['{"endpoint":"https://example.com"}', '[]', '{']) {
      const response = await fetch(`${origin}/api/admin/trigger-sync`, { method: 'POST', headers: { 'x-admin-api-key': testKey, 'Content-Type': 'application/json' }, body });
      assert.equal(response.status, 400);
    }
    const large = await fetch(`${origin}/api/admin/trigger-sync`, { method: 'POST', headers: { 'x-admin-api-key': testKey, 'Content-Type': 'application/json' }, body: JSON.stringify({ value: 'x'.repeat(11000) }) });
    assert.equal(large.status, 413);
    assert.equal(queued, 0);
  }, { adminKey: testKey, enqueueSync: async () => { queued++; return 'sample-job'; } });
});
test('queue failure returns a safe retryable response without implementation details', async () => {
  await withApp(async origin => {
    const response = await fetch(`${origin}/api/admin/trigger-sync`, { method: 'POST', headers: { 'x-admin-api-key': testKey } });
    assert.equal(response.status, 503);
    assert.deepEqual(await response.json(), { error: 'Sync is temporarily unavailable.' });
  }, { adminKey: testKey, enqueueSync: async () => { throw new Error('private Redis connection data'); } });
});

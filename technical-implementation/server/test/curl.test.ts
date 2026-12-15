import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { createApp } from '../src/app.js';
import { runCurlSecurity } from '../../tools/chaos/curl-security.mjs';

async function withApp(check: (origin: string, reads: () => number) => Promise<void>) {
  let reads = 0;
  const app = createApp({ query: async () => { reads++; return { rows: [] }; } }, 'http://localhost:8080');
  const server = app.listen(0, '127.0.0.1');
  await new Promise<void>(resolve => server.once('listening', resolve));
  try { await check(`http://127.0.0.1:${(server.address() as AddressInfo).port}`, () => reads); }
  finally { await new Promise<void>(resolve => server.close(() => resolve())); }
}

test('real curl captures blocked and allowed CORS, headers and exact invalid-price output', async () => {
  await withApp(async (origin, reads) => {
    const output: string[] = [];
    const result = await runCurlSecurity('basic', { origin, emit: (line: string) => { output.push(line); } });
    assert.equal(result.deniedOriginStatus, 403);
    assert.equal(result.invalidPriceError, 'Invalid minPrice parameter.');
    assert.equal(result.allowedOriginStatus, 200);
    assert.equal(reads(), 1, 'Blocked origin and invalid price must not read the database.');
    assert.equal(output.filter(line => line.startsWith('$ curl')).length, 3);
    assert.ok(output.some(line => line.includes('{"error":"Invalid minPrice parameter."}')));
  });
});

test('105 actual curl processes reach the 100-request boundary without extra database reads', async () => {
  await withApp(async (origin, reads) => {
    const result = await runCurlSecurity('public-rate', { origin, emit: () => undefined });
    assert.deepEqual(result.statuses, [...Array(100).fill(200), ...Array(5).fill(429)]);
    assert.equal(reads(), 100);
  });
});

test('curl evidence rejects remote origins and a real response missing required protections', async () => {
  await assert.rejects(runCurlSecurity('basic', { origin: 'https://example.com', emit: () => undefined }), /restricted/);
  const unsafe = createServer((_req, res) => { res.writeHead(403); res.end(); });
  unsafe.listen(0, '127.0.0.1');
  await new Promise<void>(resolve => unsafe.once('listening', resolve));
  try {
    const origin = `http://127.0.0.1:${(unsafe.address() as AddressInfo).port}`;
    await assert.rejects(runCurlSecurity('basic', { origin, emit: () => undefined }));
  } finally { await new Promise<void>(resolve => unsafe.close(() => resolve())); }
});

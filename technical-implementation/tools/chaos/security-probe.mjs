import assert from 'node:assert/strict';

const mode = process.argv[2];
const base = 'http://127.0.0.1:5000';
const request = (path, options = {}) => fetch(base + path, { ...options, signal: AbortSignal.timeout(8000) });
const admin = () => ({ 'x-admin-api-key': process.env.ADMIN_API_KEY });
let report;

if (mode === 'basic') {
  const health = await request('/health');
  assert.equal(health.status, 200);
  assert.equal(health.headers.get('x-content-type-options'), 'nosniff');
  assert.equal(health.headers.get('x-frame-options'), 'SAMEORIGIN');
  assert.equal(health.headers.get('x-powered-by'), null);
  const denied = await request('/api/properties', { headers: { Origin: 'https://evil-hacker-site.com' } });
  assert.equal(denied.status, 403);
  assert.equal(denied.headers.get('access-control-allow-origin'), null);
  const allowed = await request('/api/properties', { headers: { Origin: 'http://localhost:8080' } });
  assert.equal(allowed.status, 200);
  assert.equal(allowed.headers.get('access-control-allow-origin'), 'http://localhost:8080');
  for (const query of ['minPrice=-500', 'minPrice=1.5', 'minPrice=100000001', 'propertyType=castle', 'minPrice=1&minPrice=2']) {
    const response = await request(`/api/properties?${query}`);
    assert.equal(response.status, 400);
    assert.deepEqual(await response.json(), { error: query.startsWith('minPrice=') ? 'Invalid minPrice parameter.' : 'Invalid property filters.' });
  }
  for (const key of ['', 'incorrect']) {
    assert.equal((await request('/api/admin/trigger-sync', { method: 'POST', headers: { 'x-admin-api-key': key } })).status, 401);
  }
  const input = await request('/api/admin/trigger-sync', { method: 'POST', headers: { ...admin(), 'Content-Type': 'application/json' }, body: JSON.stringify({ endpoint: 'https://example.invalid/' }) });
  assert.equal(input.status, 400);
  const large = await request('/api/admin/trigger-sync', { method: 'POST', headers: { ...admin(), 'Content-Type': 'application/json' }, body: JSON.stringify({ value: 'x'.repeat(11000) }) });
  assert.equal(large.status, 413);
  report = { headers: { contentTypeOptions: 'nosniff', frameOptions: 'SAMEORIGIN', poweredBy: null }, deniedOriginStatus: 403, allowedOriginStatus: 200, invalidQueries: 5, unauthorizedAdminStatuses: [401, 401], arbitrarySyncInputStatus: 400, oversizedJsonStatus: 413 };
} else if (mode === 'public-rate') {
  const statuses = [];
  for (let i = 0; i < 105; i++) {
    const response = await request('/api/properties');
    statuses.push(response.status);
    await response.arrayBuffer();
    if (i === 104) assert.ok(Number(response.headers.get('retry-after')) > 0);
  }
  assert.deepEqual(statuses.slice(0, 100), Array(100).fill(200));
  assert.deepEqual(statuses.slice(100), Array(5).fill(429));
  report = { requests: 105, allowed: 100, limited: 5, finalStatuses: statuses.slice(-5) };
} else if (mode === 'admin-rate') {
  const statuses = [];
  for (let i = 0; i < 6; i++) {
    const response = await request('/api/admin/trigger-sync', { method: 'POST', headers: admin() });
    statuses.push(response.status);
    await response.arrayBuffer();
  }
  assert.deepEqual(statuses, [202, 202, 202, 202, 202, 429]);
  report = { requests: 6, statuses };
} else if (mode === 'trigger') {
  const response = await request('/api/admin/trigger-sync', { method: 'POST', headers: admin() });
  assert.equal(response.status, 202);
  const body = await response.json();
  assert.match(body.jobId, /^\d+$/);
  report = { jobId: body.jobId };
} else if (mode === 'queue-state') {
  const id = process.argv[3];
  assert.match(id, /^\d+$/);
  const { Queue } = await import('bullmq');
  const queue = new Queue('mls-sync-queue', { connection: { host: 'redis', port: 6379, maxRetriesPerRequest: 1 } });
  queue.on('error', () => undefined);
  try {
    const job = await queue.getJob(id);
    assert.ok(job);
    report = { id: job.id, state: await job.getState(), attemptsMade: job.attemptsMade, failedReason: /^[A-Z0-9_]+$/.test(job.failedReason || '') ? job.failedReason : null, result: job.returnvalue };
  } finally { await queue.close(); }
} else throw new Error('Unknown isolated security probe.');

console.log(JSON.stringify(report));

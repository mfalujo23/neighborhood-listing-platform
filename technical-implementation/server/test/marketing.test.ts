import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { type AddressInfo } from 'node:net';
import { type Server } from 'node:http';
import { createApp, type Database } from '../src/app.js';
import { featuredProperties, headerHeadlineAllowed, sampleContact, validatedContact } from '../../shared/marketing.js';
import { type Property } from '../../shared/types.js';

const property = (id: string) => ({ id }) as Property;
test('featured placement moves only matching eligible records into at most the first three positions', () => {
  const rows = ['regular', 'one', 'two', 'three', 'four'].map(property);
  const ranked = featuredProperties(rows, ['one', 'two', 'three', 'four', 'missing', 'one']);
  assert.deepEqual(ranked.properties.map(row => row.id), ['one', 'two', 'three', 'regular', 'four']);
  assert.deepEqual([...ranked.featuredIds], ['one', 'two', 'three']);
  const filtered = featuredProperties(rows.filter(row => ['regular', 'four'].includes(row.id)), ['one', 'two', 'three', 'four']);
  assert.deepEqual(filtered.properties.map(row => row.id), ['four', 'regular']);
  assert.deepEqual([...filtered.featuredIds], ['four']);
});
test('header uses the stricter 60-character placement limit', () => {
  assert.equal(headerHeadlineAllowed('a'.repeat(60)), true);
  assert.equal(headerHeadlineAllowed('a'.repeat(61)), false);
  assert.equal(headerHeadlineAllowed(' '.repeat(10)), false);
  assert.equal(headerHeadlineAllowed('😀'.repeat(60)), true);
});
test('sample contact resolves only to its listing-bound local route', () => {
  const contact = sampleContact('prop-101');
  assert.equal(contact?.destination, '/marketing-demo/agent/pasadena-agent');
  assert.equal(sampleContact('prop-999'), null);
  assert.equal(validatedContact(contact, 'prop-102', 'classroom-demo'), null);
  assert.equal(validatedContact({ ...contact, destination: '//evil.example/route' }, 'prop-101', 'classroom-demo'), null);
  assert.equal(validatedContact({ ...contact, verified: 'true' }, 'prop-101', 'classroom-demo'), null);
  for (const input of [null, [], 'text', {}, { verified: true }]) assert.equal(validatedContact(input, 'prop-101', 'live'), null);
});
test('live contact requires a verified record and exact reviewed HTTPS host', () => {
  const record = { propertyId: 'prop-101', agentId: 'listed-agent', agentName: 'Test Agent',
    destination: 'https://agency.example/contact/agent', scope: 'live', verified: true };
  assert.equal(validatedContact(record, 'prop-101', 'live', ['agency.example'])?.destination, record.destination);
  assert.equal(validatedContact(record, 'prop-101', 'live', []), null);
  assert.equal(validatedContact({ ...record, verified: false }, 'prop-101', 'live', ['agency.example']), null);
  for (const destination of ['javascript:alert(1)', 'http://agency.example/contact', 'https://agency.example.evil/contact',
    'https://person:password@agency.example/contact', 'https://agency.example:444/contact', 'https://example.com/contact',
    'https://agency.example/contact\nextra']) {
    assert.equal(validatedContact({ ...record, destination }, 'prop-101', 'live', ['agency.example', 'example.com']), null);
  }
  const result = validatedContact({ ...record, extra: 'must-not-be-returned' }, 'prop-101', 'live', ['agency.example']);
  assert.equal(Object.hasOwn(result!, 'extra'), false);
});

let server: Server;
let base: string;
let readCount = 0;
let unavailable = false;
const db: Database = { query: async (_sql, values) => {
  readCount++;
  if (unavailable) throw new Error('private database detail');
  return { rows: values?.[0] === 'prop-101' ? [{ id: 'prop-101' }] : [] };
} };
before(async () => {
  server = createApp(db).listen(0, '127.0.0.1');
  await new Promise<void>(resolve => server.once('listening', resolve));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
after(async () => new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve())));
test('contact endpoint uses the trusted mapping and cannot accept a visitor destination', async () => {
  const response = await fetch(`${base}/api/marketing/contact/prop-101`);
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('cache-control'), 'no-store');
  assert.deepEqual(await response.json(), sampleContact('prop-101'));
  const beforeReads = readCount;
  const injected = await fetch(`${base}/api/marketing/contact/prop-101?destination=https://evil.example`);
  assert.equal(injected.status, 400);
  assert.equal(readCount, beforeReads);
  assert.equal((await fetch(`${base}/api/marketing/contact/prop-999`)).status, 404);
  assert.equal((await fetch(`${base}/api/marketing/contact/prop-102`)).status, 404);
});
test('database failure never exposes private details or an unverified contact', async () => {
  unavailable = true;
  try {
    const response = await fetch(`${base}/api/marketing/contact/prop-101`);
    assert.equal(response.status, 503);
    assert.deepEqual(await response.json(), { error: 'Contact information is temporarily unavailable.' });
  } finally { unavailable = false; }
});

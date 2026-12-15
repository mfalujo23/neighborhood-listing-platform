import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const exec = promisify(execFile);

function loopbackOrigin(value) {
  const url = new URL(value);
  assert.ok(url.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(url.hostname)
    && !url.username && !url.password && url.pathname === '/' && !url.search && !url.hash,
  'Curl evidence is restricted to the local classroom API.');
  return url.origin;
}

function parseResponse(output) {
  const boundary = output.indexOf('\r\n\r\n');
  assert.ok(boundary > 0, 'Missing HTTP response headers.');
  const lines = output.slice(0, boundary).split('\r\n');
  const status = /^HTTP\/1\.[01] (\d{3})\b/.exec(lines.shift());
  assert.ok(status, 'Unexpected HTTP status line.');
  const headers = new Map(lines.map(line => {
    const colon = line.indexOf(':');
    assert.ok(colon > 0, 'Malformed HTTP header.');
    return [line.slice(0, colon).toLowerCase(), line.slice(colon + 1).trim()];
  }));
  return { status: Number(status[1]), headers, body: output.slice(boundary + 4) };
}

export async function runCurlSecurity(mode, { origin = 'http://localhost:5000', emit = console.log } = {}) {
  const base = loopbackOrigin(origin);
  assert.ok(['basic', 'public-rate'].includes(mode), 'Unknown curl check.');
  const binary = process.platform === 'win32' ? 'curl.exe' : 'curl';
  const safe = ['-q', '--noproxy', '*', '--proto', '=http', '--http1.1', '--connect-timeout', '2', '--max-time', '8', '-sS'];
  async function curl(args, show = true) {
    if (show) await emit(`$ ${binary} ${[...safe, ...args].map(arg => JSON.stringify(arg)).join(' ')}`);
    let result;
    try {
      result = await exec(binary, [...safe, ...args], { encoding: 'utf8', timeout: 10000, maxBuffer: 128 * 1024, windowsHide: true });
    } catch {
      throw new Error('The local curl command failed or timed out.');
    }
    if (show) await emit(result.stdout.trimEnd());
    return result.stdout;
  }
  if (mode === 'basic') {
    const denied = parseResponse(await curl(['-I', '-H', 'Origin: https://evil-hacker-site.com', `${base}/api/properties`]));
    assert.equal(denied.status, 403);
    assert.equal(denied.headers.get('x-content-type-options'), 'nosniff');
    assert.equal(denied.headers.get('x-frame-options'), 'SAMEORIGIN');
    assert.equal(denied.headers.has('x-powered-by'), false);
    assert.equal(denied.headers.has('access-control-allow-origin'), false);
    const invalid = parseResponse(await curl(['-i', `${base}/api/properties?minPrice=-500`]));
    assert.equal(invalid.status, 400);
    assert.deepEqual(JSON.parse(invalid.body), { error: 'Invalid minPrice parameter.' });
    const allowed = parseResponse(await curl(['-I', '-H', 'Origin: http://localhost:8080', `${base}/api/properties`]));
    assert.equal(allowed.status, 200);
    assert.equal(allowed.headers.get('access-control-allow-origin'), 'http://localhost:8080');
    return { client: 'curl', deniedOriginStatus: denied.status, invalidPriceStatus: invalid.status,
      invalidPriceError: JSON.parse(invalid.body).error, allowedOriginStatus: allowed.status,
      securityHeaders: ['nosniff', 'SAMEORIGIN'], serverSignature: false, hostileOriginAllowed: false };
  }
  const statuses = [];
  const nullFile = process.platform === 'win32' ? 'NUL' : '/dev/null';
  await emit('Run the following curl command 105 times, sequentially, after restarting the API:');
  for (let i = 0; i < 105; i++) {
    const result = await curl(['-o', nullFile, '-w', '%{http_code}\n', `${base}/api/properties`], i === 0);
    assert.match(result, /^\d{3}\s*$/);
    statuses.push(Number(result.trim()));
  }
  await emit(`Final five actual HTTP status codes:\n${statuses.slice(-5).join('\n')}`);
  assert.deepEqual(statuses.slice(0, 100), Array(100).fill(200));
  assert.deepEqual(statuses.slice(100), Array(5).fill(429));
  const limited = parseResponse(await curl(['-I', `${base}/api/properties`]));
  assert.equal(limited.status, 429);
  const retryAfter = Number(limited.headers.get('retry-after'));
  assert.ok(Number.isFinite(retryAfter) && retryAfter > 0);
  return { client: 'curl', requests: statuses.length, allowed: 100, limited: 5, statuses, additionalHeaderProbeStatus: limited.status, retryAfter };
}

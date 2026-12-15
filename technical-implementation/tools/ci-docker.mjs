import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { appendFile, mkdir, readFile, writeFile, unlink } from 'node:fs/promises';
import { resolve } from 'node:path';
import { verifyRetry } from './chaos/verify-retry.mjs';
import { runCurlSecurity } from './chaos/curl-security.mjs';

const project = process.env.COMPOSE_PROJECT_NAME;
if (process.env.GITHUB_ACTIONS !== 'true' || process.env.RUNNER_OS !== 'Linux' || !/^cis3610-hardening-\d+-\d+$/.test(project ?? '')) {
  throw new Error('This cleanup test is restricted to its isolated GitHub Linux runner project.');
}
const reports = resolve('ci-results');
await mkdir(reports, { recursive: true });
const password = randomBytes(32).toString('hex');
const adminKey = randomBytes(32).toString('hex');
const deadline = Date.now() + 12 * 60 * 1000;
const compose = ['compose', '-p', project, '-f', 'docker-compose.prod.yml', '--profile', 'chaos'];
const scannerName = `${project}-scanner`;
const browserName = `${project}-browser`;
const checks = [];
let envCreated = false;
let passed = false;
const redact = text => text.replaceAll(password, '[redacted]').replaceAll(adminKey, '[redacted]');
const childEnv = { ...process.env, DOCKER_CONTEXT: 'default' };
delete childEnv.DOCKER_HOST;
const delay = ms => new Promise(resolveDelay => setTimeout(resolveDelay, ms));

function command(args, { timeout = 60000, cleanup = false, allowFailure = false, input } = {}) {
  const remaining = deadline - Date.now();
  if (!cleanup && remaining <= 0) throw new Error('Container check time budget exceeded.');
  const result = spawnSync('docker', args, {
    encoding: 'utf8', input, env: childEnv, maxBuffer: 12 * 1024 * 1024,
    timeout: cleanup ? timeout : Math.min(timeout, remaining),
  });
  const output = redact((result.stdout || '') + (result.stderr || ''));
  if (!allowFailure && (result.status !== 0 || result.error)) {
    const error = new Error(`Docker command failed: ${args.slice(0, 7).join(' ')} (exit ${result.status ?? 'timeout'})`);
    error.output = output;
    throw error;
  }
  return { output, exitCode: result.status };
}
const dc = (args, options) => command([...compose, ...args], options);
async function record(name, task) {
  const detail = await task();
  checks.push({ name, passed: true, detail });
  console.log(`PASS: ${name}`);
  console.log(redact(JSON.stringify(detail)));
}
async function save(name, value) {
  await writeFile(resolve(reports, name), JSON.stringify(value, null, 2) + '\n');
}
async function terminal(text) {
  const safe = redact(text);
  console.log(safe);
  await appendFile(resolve(reports, 'curl-terminal.txt'), safe + '\n');
}
async function privateEnvironment(endpoint, initial = false) {
  assert.ok(['properties', 'fail'].includes(endpoint));
  await writeFile('.env', `NODE_ENV=production\nPOSTGRES_USER=prod_re_admin\nPOSTGRES_PASSWORD=${password}\nPOSTGRES_DB=real_estate_prod\nADMIN_API_KEY=${adminKey}\nENABLE_CLASSROOM_SYNC=true\nRESO_API_BASE_URL=http://controlled-upstream:5050/${endpoint}\n`,
    { flag: initial ? 'wx' : 'w', mode: 0o600 });
}
async function response(path) {
  const result = await fetch(`http://127.0.0.1:8080${path}`, { signal: AbortSignal.timeout(5000) });
  assert.equal(result.status, 200, path);
  return result;
}
async function waitForPage() {
  for (let attempt = 0; attempt < 30; attempt++) {
    try { await (await response('/')).text(); return; } catch { await delay(1000); }
  }
  throw new Error('Frontend did not become available.');
}
function sql(statement) {
  return dc(['exec', '-T', 'db', 'psql', '-U', 'prod_re_admin', '-d', 'real_estate_prod', '-v', 'ON_ERROR_STOP=1', '-At', '-c', statement]).output.trim();
}
function snapshot() {
  return sql("SELECT coalesce(json_agg(p ORDER BY id)::text,'[]') FROM properties p");
}
function health() {
  const result = dc(['exec', '-T', 'api', 'node', '--input-type=module', '-e',
    "const r=await fetch('http://127.0.0.1:5000/health',{signal:AbortSignal.timeout(5000)});if(r.status!==200)process.exit(1);console.log(JSON.stringify(await r.json()));"]);
  assert.deepEqual(JSON.parse(result.output), { status: 'healthy', database: 'connected' });
}
async function waitForHealth() {
  for (let attempt = 0; attempt < 20; attempt++) {
    try { health(); return; } catch { await delay(1000); }
  }
  throw new Error('API did not recover database connectivity.');
}
async function restartApi() {
  dc(['restart', '--timeout', '10', 'api']);
  await waitForHealth();
}
async function recreateApi() {
  dc(['up', '--detach', '--force-recreate', '--no-deps', '--wait', '--wait-timeout', '60', 'api'], { timeout: 80000 });
  await waitForHealth();
  // NGINX resolves its upstream when starting; resolve the recreated API again.
  dc(['restart', '--timeout', '10', 'client']);
  await waitForPage();
}
const probeSource = await readFile('tools/chaos/security-probe.mjs', 'utf8');
function probe(mode, id) {
  const args = ['exec', '-T', 'api', 'node', '--input-type=module', '-', mode];
  if (id) args.push(id);
  return JSON.parse(dc(args, { input: probeSource }).output);
}
async function waitForJob(id, expectedState) {
  for (let attempt = 0; attempt < 35; attempt++) {
    const state = probe('queue-state', id);
    if (state.state === expectedState) return state;
    if (state.state === 'failed' && expectedState !== 'failed') throw new Error('Recovery queue job failed.');
    await delay(1000);
  }
  throw new Error(`Queue job did not reach ${expectedState}.`);
}
async function flag(name) { await save(`${name}.json`, { at: new Date().toISOString() }); }
async function waitForFlag(name) {
  const limit = Math.min(deadline, Date.now() + 90000);
  while (Date.now() < limit) {
    try { return JSON.parse(await readFile(resolve(reports, `${name}.json`), 'utf8')); } catch (error) {
      if (error.code !== 'ENOENT' && !(error instanceof SyntaxError)) throw error;
    }
    try {
      const final = JSON.parse(await readFile(resolve(reports, 'browser-resilience.json'), 'utf8'));
      if (!final.passed) throw new Error('Browser drill reported a failure.');
    } catch (error) { if (error.code !== 'ENOENT' && !(error instanceof SyntaxError)) throw error; }
    const state = command(['inspect', '--format', '{{.State.Running}}', browserName], { allowFailure: true }).output.trim();
    if (state === 'false') throw new Error('Browser drill container stopped before completing its next step.');
    await delay(500);
  }
  throw new Error(`Timed out waiting for ${name}.`);
}
function browserArgs(name) {
  return ['--name', name, '--network', `${project}_platform-net`, '--user', `${process.getuid()}:${process.getgid()}`,
    '--cap-drop', 'ALL', '--security-opt', 'no-new-privileges', '--memory', '2g', '--cpus', '2',
    '--env', 'HOME=/tmp', '--mount', `type=bind,src=${reports},dst=/reports`];
}

try {
  console.log(`::add-mask::${password}`);
  console.log(`::add-mask::${adminKey}`);
  await privateEnvironment('properties', true);
  envCreated = true;
  await terminal(`Michael Falujo\nSecurity & Production Hardening Audit\nSource: ${process.env.SOURCE_HEAD_SHA}\nTested commit: ${process.env.GITHUB_SHA}\nIsolated production containers on this GitHub runner.\n`);
  await writeFile(resolve(reports, 'docker-version.txt'), command(['version']).output);
  await writeFile(resolve(reports, 'compose-version.txt'), command(['compose', 'version']).output);
  dc(['config', '--quiet']);
  const started = dc(['up', '--build', '--detach', '--wait', '--wait-timeout', '90'], { timeout: 420000 });
  await writeFile(resolve(reports, 'compose-build.txt'), started.output);
  await record('Database and API health', async () => { health(); return { status: 'healthy' }; });
  await waitForPage();
  await record('Frontend and sample API responses', async () => {
    const frontend = await response('/');
    assert.equal(frontend.headers.get('x-content-type-options'), 'nosniff');
    assert.equal(frontend.headers.get('x-frame-options'), 'SAMEORIGIN');
    assert.match(await frontend.text(), /id="root"/);
    const properties = await (await response('/api/properties')).json();
    assert.deepEqual(properties.map(row => row.id).sort(), ['prop-101', 'prop-102', 'prop-103']);
    const sponsor = await (await response('/api/sponsors')).json();
    assert.equal(sponsor.id, 'spon-01');
    assert.equal(sponsor.businessName, 'Pacific Coast Mortgage');
    assert.equal(sql('SELECT count(*) FROM properties'), '3');
    assert.equal(sql('SELECT count(*) FROM sponsors'), '1');
    return { pageStatus: 200, propertyCount: 3, sponsorCount: 1, frontendHeaders: 'nosniff and SAMEORIGIN' };
  });
  await record('Unprivileged application containers and private data network', async () => {
    const api = dc(['exec', '-T', 'api', 'whoami']).output.trim();
    const client = dc(['exec', '-T', 'client', 'whoami']).output.trim();
    assert.equal(api, 'node'); assert.equal(client, 'nginx');
    await terminal(`$ docker ${compose.join(' ')} exec -T api whoami\n${api}\n$ docker ${compose.join(' ')} exec -T client whoami\n${client}`);
    for (const service of ['db', 'redis']) {
      const id = dc(['ps', '-q', service]).output.trim();
      assert.match(id, /^[a-f0-9]{12,64}$/);
      const ports = JSON.parse(command(['inspect', '--format', '{{json .HostConfig.PortBindings}}', id]).output);
      assert.equal(Object.keys(ports ?? {}).length, 0);
      const networks = JSON.parse(command(['inspect', '--format', '{{json .NetworkSettings.Networks}}', id]).output);
      assert.deepEqual(Object.keys(networks), [`${project}_data-net`]);
    }
    assert.equal(command(['network', 'inspect', '--format', '{{.Internal}}', `${project}_data-net`]).output.trim(), 'true');
    return { api, client, databasePublishedPorts: 0, redisPublishedPorts: 0, dataNetworkInternal: true };
  });
  await record('Headers, exact-origin CORS, input limits and admin guard', async () => probe('basic'));
  await restartApi();
  await record('Literal curl headers, CORS and invalid price evidence', async () => {
    const result = await runCurlSecurity('basic', { emit: terminal });
    await save('curl-security.json', result);
    return result;
  });
  await restartApi();
  await record('Public rate limit with curl: 100 requests, then five rejections', async () => {
    const result = await runCurlSecurity('public-rate', { emit: terminal });
    await save('curl-rate-limit.json', result);
    return result;
  });
  await restartApi();
  await record('Admin rate limit: five requests, then one rejection', async () => probe('admin-rate'));
  await restartApi();

  const build = command(['build', '--tag', `${project}-a11y`, 'tools/accessibility'], { timeout: 240000 });
  await writeFile(resolve(reports, 'scanner-build.txt'), build.output);
  command(['run', '--detach', ...browserArgs(browserName), `${project}-a11y`, 'node', 'resilience.mjs']);
  await record('Actual database outage, keyboard recovery and broken-image fallback', async () => {
    await waitForFlag('browser-ready');
    dc(['stop', '--timeout', '10', 'db']);
    await flag('database-stopped');
    await waitForFlag('browser-outage-checked');
    dc(['up', '--detach', '--wait', '--wait-timeout', '60', 'db'], { timeout: 80000 });
    await waitForHealth();
    await flag('database-restored');
    await waitForFlag('browser-recovery-checked');
    const originalUrl = sql("SELECT image_url FROM properties WHERE id='prop-101'");
    assert.ok(originalUrl.startsWith('https://images.unsplash.com/'));
    sql("UPDATE properties SET image_url='https://broken-domain.invalid/missing-house.jpg' WHERE id='prop-101'");
    await flag('image-broken');
    await waitForFlag('browser-image-checked');
    sql(`UPDATE properties SET image_url='${originalUrl.replaceAll("'", "''")}' WHERE id='prop-101'`);
    await flag('image-restored');
    const browser = await waitForFlag('browser-resilience');
    assert.equal(browser.passed, true);
    return { databaseStoppedAndRestored: true, browserChecks: browser.checks.length,
      keyboardRetryWithoutReload: true, svgFallbackRatio: '16:9', originalAltPreserved: true, originalUrlRestored: true };
  });

  await record('BullMQ controlled HTTP 500 retries and retained failure', async () => {
    const before = snapshot();
    await privateEnvironment('fail');
    await recreateApi();
    const { jobId } = probe('trigger');
    const job = await waitForJob(jobId, 'failed');
    const logs = dc(['logs', '--no-color', '--timestamps', 'api']).output;
    const retry = verifyRetry(job, logs);
    assert.equal(snapshot(), before, 'Failed sync must not change sample rows.');
    const result = { ...retry, jobId, rowsUnchanged: true, upstream: 'Isolated controlled-upstream service, HTTP 500; no real RESO feed.' };
    await save('queue-failure.json', result);
    await writeFile(resolve(reports, 'queue-failure-logs.txt'), logs);
    await privateEnvironment('properties');
    await recreateApi();
    const recoveryId = probe('trigger').jobId;
    assert.notEqual(recoveryId, jobId);
    const recovery = await waitForJob(recoveryId, 'completed');
    assert.equal(recovery.result.count, 3);
    assert.equal(snapshot(), before);
    assert.equal(probe('queue-state', jobId).state, 'failed');
    await save('queue-recovery.json', { recoveryId, state: recovery.state, count: 3, rowsMatchSeed: true, previousFailedJobRetained: true });
    return { ...result, recoveryCompleted: true, recoveryCount: 3 };
  });
  await record('Sample data and named volume survive database recreation', async () => {
    sql('CREATE TABLE ci_volume_probe (id integer PRIMARY KEY); INSERT INTO ci_volume_probe VALUES (1)');
    const before = dc(['ps', '-q', 'db']).output.trim();
    dc(['up', '--detach', '--force-recreate', '--wait', '--wait-timeout', '60', 'db'], { timeout: 80000 });
    const after = dc(['ps', '-q', 'db']).output.trim();
    assert.notEqual(after, before);
    assert.equal(sql('SELECT id FROM ci_volume_probe'), '1');
    assert.equal(sql('SELECT count(*) FROM properties'), '3');
    assert.equal(sql('SELECT count(*) FROM sponsors'), '1');
    await waitForHealth();
    return { recreated: true, markerPreserved: true, propertyCount: 3, sponsorCount: 1 };
  });
  await record('Docker accessibility thresholds', async () => {
    const scan = command(['run', '--rm', ...browserArgs(scannerName), `${project}-a11y`], { timeout: 240000 });
    await writeFile(resolve(reports, 'scanner-run.txt'), scan.output);
    return JSON.parse(await readFile(resolve(reports, 'accessibility-summary.json'), 'utf8'));
  });
  passed = true;
} catch (error) {
  checks.push({ name: 'Container check failure', passed: false, message: redact(error.message) });
  if (error.output) await writeFile(resolve(reports, 'failure-output.txt'), error.output);
  console.error(redact(error.message));
  process.exitCode = 1;
} finally {
  if (envCreated) {
    await writeFile(resolve(reports, 'compose-status.json'), dc(['ps', '--all', '--format', 'json'], { cleanup: true, allowFailure: true, timeout: 15000 }).output);
    await writeFile(resolve(reports, 'container-logs.txt'), dc(['logs', '--no-color', '--timestamps'], { cleanup: true, allowFailure: true, timeout: 15000 }).output);
    await writeFile(resolve(reports, 'browser-container.txt'), command(['logs', browserName], { cleanup: true, allowFailure: true, timeout: 10000 }).output);
    command(['rm', '--force', scannerName, browserName], { cleanup: true, allowFailure: true, timeout: 10000 });
    const cleanup = dc(['down', '--volumes', '--timeout', '10'], { cleanup: true, allowFailure: true, timeout: 30000 });
    await writeFile(resolve(reports, 'cleanup.txt'), cleanup.output);
    if (cleanup.exitCode !== 0) { passed = false; process.exitCode = 1; checks.push({ name: 'Cleanup', passed: false }); }
    await unlink('.env');
  }
  await save('verification.json', {
    checkedAt: new Date().toISOString(), sourceCommit: process.env.GITHUB_SHA, sourceHead: process.env.SOURCE_HEAD_SHA,
    scope: 'Isolated GitHub runner containers with classroom records and a controlled upstream; no Vercel, Supabase, licensed RESO feed, human screen-reader or participant result.',
    project, passed, checks,
  });
}

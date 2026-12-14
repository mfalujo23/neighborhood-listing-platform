import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { mkdir, writeFile, unlink } from 'node:fs/promises';
import { resolve } from 'node:path';

const project = process.env.COMPOSE_PROJECT_NAME;
if (process.env.GITHUB_ACTIONS !== 'true' || process.env.RUNNER_OS !== 'Linux' || !/^cis3610-technical-\d+-\d+$/.test(project ?? '')) {
  throw new Error('This destructive-cleanup test is restricted to its isolated GitHub Linux runner project.');
}
const reports = resolve('ci-results');
await mkdir(reports, { recursive: true });
const password = randomBytes(24).toString('hex');
const deadline = Date.now() + 12 * 60 * 1000;
const compose = ['compose', '-p', project, '-f', 'docker-compose.prod.yml'];
const scannerName = `${project}-scanner`;
const checks = [];
let envCreated = false;
let passed = false;
const redact = text => text.replaceAll(password, '[redacted]');
const childEnv = { ...process.env, DOCKER_CONTEXT: 'default' };
delete childEnv.DOCKER_HOST;

function command(args, { timeout = 60000, cleanup = false, allowFailure = false, input } = {}) {
  const remaining = deadline - Date.now();
  if (!cleanup && remaining <= 0) throw new Error('Container check time budget exceeded.');
  const result = spawnSync('docker', args, {
    encoding: 'utf8', input, env: childEnv, maxBuffer: 12 * 1024 * 1024,
    timeout: cleanup ? timeout : Math.min(timeout, remaining),
  });
  const output = redact((result.stdout || '') + (result.stderr || ''));
  if (!allowFailure && (result.status !== 0 || result.error)) {
    const error = new Error(`Docker command failed: ${args.slice(0, 6).join(' ')} (exit ${result.status ?? 'timeout'})`);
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
}
async function response(path) {
  const result = await fetch(`http://127.0.0.1:8080${path}`, { signal: AbortSignal.timeout(5000) });
  assert.equal(result.status, 200, path);
  return result;
}
async function waitForPage() {
  for (let attempt = 0; attempt < 30; attempt++) {
    try { const result = await response('/'); await result.text(); return; } catch {
      await new Promise(resolve => setTimeout(resolve, 1000));
    }
  }
  throw new Error('Frontend did not become available.');
}
function sql(statement) {
  return dc(['exec', '-T', 'db', 'psql', '-U', 'postgres', '-d', 'real_estate_db', '-v', 'ON_ERROR_STOP=1', '-At', '-c', statement]).output.trim();
}
function health() {
  const result = dc(['exec', '-T', 'api', 'node', '--input-type=module', '-e',
    "const r=await fetch('http://127.0.0.1:5000/health',{signal:AbortSignal.timeout(5000)});if(r.status!==200)process.exit(1);console.log(JSON.stringify(await r.json()));"]);
  assert.deepEqual(JSON.parse(result.output), { status: 'healthy', database: 'connected' });
}
async function waitForHealth() {
  for (let attempt = 0; attempt < 20; attempt++) {
    try { health(); return; } catch { await new Promise(resolve => setTimeout(resolve, 1000)); }
  }
  throw new Error('API did not recover database connectivity.');
}

try {
  console.log(`::add-mask::${password}`);
  await writeFile('.env', `POSTGRES_USER=postgres\nPOSTGRES_PASSWORD=${password}\nPOSTGRES_DB=real_estate_db\n`, { flag: 'wx', mode: 0o600 });
  envCreated = true;
  await writeFile(resolve(reports, 'docker-version.txt'), command(['version']).output);
  await writeFile(resolve(reports, 'compose-version.txt'), command(['compose', 'version']).output);
  dc(['config', '--quiet']);
  const started = dc(['up', '--build', '--detach', '--wait', '--wait-timeout', '90'], { timeout: 420000 });
  await writeFile(resolve(reports, 'compose-build.txt'), started.output);
  await record('Database and API health', async () => { health(); return { status: 'healthy' }; });
  await waitForPage();
  await record('Frontend and sample API responses', async () => {
    const page = await (await response('/')).text();
    assert.match(page, /id="root"/);
    const properties = await (await response('/api/properties')).json();
    assert.ok(Array.isArray(properties));
    assert.deepEqual(properties.map(row => row.id).sort(), ['prop-101', 'prop-102', 'prop-103']);
    const sponsor = await (await response('/api/sponsors')).json();
    assert.equal(sponsor.id, 'spon-01');
    assert.equal(sponsor.businessName, 'Pacific Coast Mortgage');
    assert.equal(sql('SELECT count(*) FROM properties'), '3');
    assert.equal(sql('SELECT count(*) FROM sponsors'), '1');
    return { pageStatus: 200, propertyCount: 3, sponsorCount: 1 };
  });
  await record('Unprivileged application containers', async () => {
    const api = dc(['exec', '-T', 'api', 'whoami']).output.trim();
    const client = dc(['exec', '-T', 'client', 'whoami']).output.trim();
    assert.equal(api, 'node'); assert.equal(client, 'nginx');
    return { api, client };
  });
  await record('Sample data and named volume survive database restart and recreation', async () => {
    sql('CREATE TABLE ci_volume_probe (id integer PRIMARY KEY); INSERT INTO ci_volume_probe VALUES (1)');
    const before = dc(['ps', '-q', 'db']).output.trim();
    dc(['restart', '--timeout', '10', 'db']);
    dc(['up', '--detach', '--wait', '--wait-timeout', '60', 'db']);
    assert.equal(sql('SELECT id FROM ci_volume_probe'), '1');
    dc(['up', '--detach', '--force-recreate', '--wait', '--wait-timeout', '60', 'db']);
    const after = dc(['ps', '-q', 'db']).output.trim();
    assert.notEqual(after, before);
    assert.equal(sql('SELECT id FROM ci_volume_probe'), '1');
    assert.equal(sql('SELECT count(*) FROM properties'), '3');
    assert.equal(sql('SELECT count(*) FROM sponsors'), '1');
    await waitForHealth();
    assert.equal((await (await response('/api/properties')).json()).length, 3);
    return { recreated: true, markerPreserved: true, propertyCount: 3, sponsorCount: 1 };
  });
  const build = command(['build', '--tag', `${project}-a11y`, 'tools/accessibility'], { timeout: 240000 });
  await writeFile(resolve(reports, 'scanner-build.txt'), build.output);
  await record('Docker accessibility thresholds', async () => {
    const scan = command(['run', '--rm', '--name', scannerName, '--network', `${project}_platform-net`,
      '--user', `${process.getuid()}:${process.getgid()}`, '--cap-drop', 'ALL', '--security-opt', 'no-new-privileges',
      '--memory', '2g', '--cpus', '2', '--env', 'HOME=/tmp', '--mount', `type=bind,src=${reports},dst=/reports`,
      `${project}-a11y`], { timeout: 240000 });
    await writeFile(resolve(reports, 'scanner-run.txt'), scan.output);
    return { lighthouseAccessibilityMinimum: 90, axeCriticalMaximum: 0 };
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
    command(['rm', '--force', scannerName], { cleanup: true, allowFailure: true, timeout: 10000 });
    const cleanup = dc(['down', '--volumes', '--timeout', '10'], { cleanup: true, allowFailure: true, timeout: 30000 });
    await writeFile(resolve(reports, 'cleanup.txt'), cleanup.output);
    if (cleanup.exitCode !== 0) { passed = false; process.exitCode = 1; checks.push({ name: 'Cleanup', passed: false }); }
    await unlink('.env');
  }
  await writeFile(resolve(reports, 'verification.json'), JSON.stringify({
    checkedAt: new Date().toISOString(), sourceCommit: process.env.GITHUB_SHA,
    scope: 'Isolated GitHub runner containers with classroom sample records; no hosted deployment or screen-reader result.',
    project, passed, checks,
  }, null, 2) + '\n');
}

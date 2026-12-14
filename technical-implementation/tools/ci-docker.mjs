import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { mkdir, readFile, writeFile, unlink } from 'node:fs/promises';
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

function command(args, { timeout = 60000, cleanup = false, allowFailure = false, input, environment = {} } = {}) {
  const remaining = deadline - Date.now();
  if (!cleanup && remaining <= 0) throw new Error('Container check time budget exceeded.');
  const result = spawnSync('docker', args, {
    encoding: 'utf8', input, env: { ...childEnv, ...environment }, maxBuffer: 12 * 1024 * 1024,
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

async function developmentBrowserProbe() {
  const assert = (await import('node:assert/strict')).default;
  const { spawn } = await import('node:child_process');
  const { readFile, writeFile } = await import('node:fs/promises');
  const { createHash, randomBytes } = await import('node:crypto');
  const file = '/probe/App.tsx';
  const original = await readFile(file);
  const originalHeading = 'Featured Real Estate';
  const needle = `<h1>${originalHeading}</h1>`;
  const source = original.toString('utf8');
  assert.equal(source.split(needle).length, 2, 'Expected exactly one heading marker target.');
  const suffix = randomBytes(8).toString('hex');
  const changedHeading = `${originalHeading} - CI ${suffix}`;
  const modified = source.replace(needle, `<h1>${changedHeading}</h1>`);
  const hash = bytes => createHash('sha256').update(bytes).digest('hex');
  const expires = Date.now() + 90000;
  const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
  let browserError;
  const browser = spawn('/usr/bin/chromium', [
    '--headless', '--no-sandbox', '--disable-dev-shm-usage', '--no-first-run',
    '--no-default-browser-check', '--disable-background-networking',
    '--remote-debugging-address=127.0.0.1', '--remote-debugging-port=9222',
    `--user-data-dir=/tmp/hmr-${suffix}`, 'about:blank',
  ], { stdio: 'ignore' });
  browser.on('error', error => { browserError = error; });
  let socket;
  let sequence = 0;
  const pending = new Map();
  let mainNavigations = 0;
  let websocketHandshakes = 0;
  let touched = false;
  let detail;
  async function until(task, label, limit = 20000) {
    const stop = Math.min(expires, Date.now() + limit);
    let last;
    while (Date.now() < stop) {
      if (browserError) throw browserError;
      try { const result = await task(); if (result) return result; } catch (error) { last = error; }
      await pause(250);
    }
    throw new Error(`${label} timed out${last ? `: ${last.message}` : ''}`);
  }
  function call(method, params = {}) {
    assert.ok(Date.now() < expires, 'Browser probe time budget exceeded.');
    const id = ++sequence;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => { pending.delete(id); reject(new Error(`${method} timed out`)); }, 5000);
      pending.set(id, { resolve, reject, timer });
      socket.send(JSON.stringify({ id, method, params }));
    });
  }
  async function evaluate(expression) {
    const result = await call('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
    if (result.exceptionDetails) throw new Error('Browser evaluation failed.');
    return result.result.value;
  }
  async function headingEquals(value, requireToken = false) {
    return until(async () => {
      const state = await evaluate(`({ heading: document.querySelector('h1')?.textContent, token: window.__cisHmrToken })`);
      if (requireToken) assert.equal(state.token, suffix, 'The document reloaded instead of updating in place.');
      return state.heading === value && state;
    }, `Heading ${value}`);
  }
  try {
    const target = await until(async () => {
      const response = await fetch('http://127.0.0.1:9222/json/list', { signal: AbortSignal.timeout(1500) });
      return (await response.json()).find(item => item.type === 'page' && item.webSocketDebuggerUrl);
    }, 'Chromium startup', 15000);
    socket = new WebSocket(target.webSocketDebuggerUrl);
    await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('Browser connection timed out')), 5000);
      socket.addEventListener('open', () => { clearTimeout(timer); resolve(); }, { once: true });
      socket.addEventListener('error', () => { clearTimeout(timer); reject(new Error('Browser connection failed')); }, { once: true });
    });
    socket.addEventListener('message', event => {
      const message = JSON.parse(event.data);
      if (message.id && pending.has(message.id)) {
        const item = pending.get(message.id);
        pending.delete(message.id); clearTimeout(item.timer);
        if (message.error) item.reject(new Error(message.error.message));
        else item.resolve(message.result);
      }
      if (message.method === 'Page.frameNavigated' && !message.params.frame.parentId) mainNavigations++;
      if (message.method === 'Network.webSocketHandshakeResponseReceived' && message.params.response.status === 101) websocketHandshakes++;
    });
    await call('Page.enable');
    await call('Runtime.enable');
    await call('Network.enable');
    await until(async () => {
      const response = await fetch('http://127.0.0.1:3000/', { signal: AbortSignal.timeout(1500) });
      return response.status === 200;
    }, 'Development frontend startup');
    await call('Page.navigate', { url: 'http://127.0.0.1:3000/' });
    await headingEquals(originalHeading);
    await until(async () => websocketHandshakes > 0, 'Development hot-reload websocket');
    const properties = await evaluate(`fetch('/api/properties').then(async response => ({ status: response.status, ids: (await response.json()).map(row => row.id).sort() }))`);
    assert.deepEqual(properties, { status: 200, ids: ['prop-101', 'prop-102', 'prop-103'] });
    await evaluate(`window.__cisHmrToken = ${JSON.stringify(suffix)}`);
    const before = mainNavigations;
    touched = true;
    await writeFile(file, modified, 'utf8');
    await headingEquals(changedHeading, true);
    assert.equal(mainNavigations, before, 'Hot update caused a navigation.');
    await writeFile(file, original);
    await headingEquals(originalHeading, true);
    assert.equal(mainNavigations, before, 'Restoration caused a navigation.');
    assert.deepEqual(await readFile(file), original, 'Source was not restored byte for byte.');
    detail = {
      target: 'http://127.0.0.1:3000/', originalHeading, changedHeading,
      propertyResponseStatus: properties.status, propertyCount: properties.ids.length,
      headingUpdatedWithoutReload: true, originalHeadingRestoredWithoutReload: true,
      sourceSha256Before: hash(original), sourceSha256After: hash(await readFile(file)),
      additionalNavigations: mainNavigations - before,
      hotReloadWebsocketObserved: websocketHandshakes > 0,
    };
  } finally {
    if (touched) await writeFile(file, original);
    for (const item of pending.values()) { clearTimeout(item.timer); item.reject(new Error('Probe closed')); }
    pending.clear();
    socket?.close();
    browser.kill('SIGKILL');
  }
  console.log(JSON.stringify(detail));
}

async function verifyDevelopmentHotReload() {
  const devProject = `${project}-dev`;
  const browserName = `${devProject}-browser`;
  const devCompose = ['compose', '-p', devProject, '-f', 'docker-compose.yml'];
  const devEnvironment = { POSTGRES_PORT: '0', PORT: '0', CLIENT_PORT: '0', FRONTEND_URL: 'http://127.0.0.1:3000' };
  const dd = (args, options = {}) => command([...devCompose, ...args], { ...options, environment: devEnvironment });
  const sourceFile = resolve('client/src/App.tsx');
  const original = await readFile(sourceFile);
  let started = false;
  let browserStarted = false;
  let cleanupError;
  try {
    assert.equal(command(['ps', '--all', '--quiet', '--filter', `label=com.docker.compose.project=${devProject}`]).output.trim(), '', 'Development project already has containers.');
    assert.equal(command(['volume', 'ls', '--quiet', '--filter', `label=com.docker.compose.project=${devProject}`]).output.trim(), '', 'Development project already has volumes.');
    assert.equal(command(['ps', '--all', '--quiet', '--filter', `name=^/${browserName}$`]).output.trim(), '', 'Development browser name already exists.');
    dd(['config', '--quiet']);
    await writeFile(resolve(reports, 'development-project-created.txt'), devProject + '\n', { flag: 'wx' });
    started = true;
    const startup = dd(['up', '--build', '--detach', '--wait', '--wait-timeout', '90'], { timeout: 240000 });
    await writeFile(resolve(reports, 'development-build.txt'), startup.output);
    const containerId = dd(['ps', '-q', 'client']).output.trim();
    const mounts = JSON.parse(command(['inspect', '--format', '{{json .Mounts}}', containerId]).output);
    assert.ok(mounts.some(mount => mount.Type === 'bind' && mount.Source === resolve('client') && mount.Destination === '/app/client'), 'Development client source is not bind-mounted.');
    const health = dd(['exec', '-T', 'api', 'node', '--input-type=module', '-e', "const r=await fetch('http://127.0.0.1:5000/health',{signal:AbortSignal.timeout(5000)});if(r.status!==200)process.exit(1);console.log(JSON.stringify(await r.json()));"]);
    assert.deepEqual(JSON.parse(health.output), { status: 'healthy', database: 'connected' });
    browserStarted = true;
    const browser = command(['run', '--rm', '--interactive', '--name', browserName,
      '--label', `com.docker.compose.project=${devProject}`, '--network', `container:${containerId}`,
      '--user', `${process.getuid()}:${process.getgid()}`, '--cap-drop', 'ALL', '--security-opt', 'no-new-privileges',
      '--memory', '1g', '--cpus', '2', '--env', 'HOME=/tmp',
      '--mount', `type=bind,src=${sourceFile},dst=/probe/App.tsx`,
      `${project}-a11y`, 'node', '--input-type=module', '-'], {
      timeout: 110000,
      input: `(${developmentBrowserProbe.toString()})().catch(error => { console.error(error.message); process.exitCode = 1; });`,
    });
    const detail = JSON.parse(browser.output.trim());
    assert.deepEqual(await readFile(sourceFile), original, 'Probe did not restore its mounted source.');
    await writeFile(resolve(reports, 'development-hot-reload.json'), JSON.stringify({ checkedAt: new Date().toISOString(), devProject, ...detail }, null, 2) + '\n');
    return { devProject, developmentHealth: 'healthy', sourceBindMountVerified: true, ...detail };
  } finally {
    // Stop the only writer before restoring the host backup, including timeout failures.
    if (browserStarted) command(['rm', '--force', browserName], { cleanup: true, allowFailure: true, timeout: 10000 });
    if (browserStarted) {
      try {
        await writeFile(sourceFile, original);
        assert.deepEqual(await readFile(sourceFile), original, 'Host source restoration failed.');
      } catch (error) { cleanupError = error; }
    }
    if (started) {
      const status = dd(['ps', '--all', '--format', 'json'], { cleanup: true, allowFailure: true, timeout: 10000 });
      const logs = dd(['logs', '--no-color', '--timestamps'], { cleanup: true, allowFailure: true, timeout: 10000 });
      const cleanup = dd(['down', '--volumes', '--timeout', '10'], { cleanup: true, allowFailure: true, timeout: 30000 });
      // The explicit project uses no external volumes. No global prune or unrelated removal.
      if (cleanup.exitCode !== 0) cleanupError ||= new Error('Development project cleanup failed.');
      await writeFile(resolve(reports, 'development-status.json'), status.output);
      await writeFile(resolve(reports, 'development-logs.txt'), logs.output);
      await writeFile(resolve(reports, 'development-cleanup.txt'), cleanup.output);
    }
    if (cleanupError) throw cleanupError;
  }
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
  await record('Development containers and mounted-source hot reload', verifyDevelopmentHotReload);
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

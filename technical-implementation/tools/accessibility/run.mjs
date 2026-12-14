import { spawnSync } from 'node:child_process';
import { readFile, writeFile } from 'node:fs/promises';
import { evaluateReports } from './verify.mjs';

const target = 'http://client:8080/';
function run(tool, args, timeout = 85000) {
  const result = spawnSync(tool, args, { encoding: 'utf8', timeout, maxBuffer: 16 * 1024 * 1024 });
  return { status: result.status, stdout: result.stdout || '', stderr: result.stderr || '', error: result.error?.code };
}
try {
  const versions = [run('chromium', ['--version']), run('axe', ['--version']), run('lighthouse', ['--version'])];
  await writeFile('/reports/scanner-versions.txt', versions.map(result => result.stdout + result.stderr).join('\n'));
  const axe = run('axe', [target, '--save=axe.json', '--dir=/reports', '--load-delay=2000', '--timeout=60',
    '--chrome-path=/usr/bin/chromium', '--chromedriver-path=/usr/bin/chromedriver',
    '--chrome-options=no-sandbox,disable-setuid-sandbox,disable-dev-shm-usage']);
  await writeFile('/reports/axe-diagnostics.txt', axe.stdout + axe.stderr);
  if (axe.status !== 0 || axe.error) throw new Error('AXE_EXECUTION_FAILED');
  const lighthouse = run('lighthouse', [target, '--output=json',
    '--output-path=/reports/lighthouse.json', '--quiet',
    '--chrome-flags=--headless --no-sandbox --disable-dev-shm-usage'], 120000);
  await writeFile('/reports/lighthouse-diagnostics.txt', lighthouse.stdout + lighthouse.stderr);
  if (lighthouse.status !== 0 || lighthouse.error) throw new Error('LIGHTHOUSE_EXECUTION_FAILED');
  const result = evaluateReports(JSON.parse(await readFile('/reports/axe.json', 'utf8')), JSON.parse(await readFile('/reports/lighthouse.json', 'utf8')));
  await writeFile('/reports/accessibility-summary.json', JSON.stringify({ checkedAt: new Date().toISOString(), ...result }, null, 2) + '\n');
  console.log(JSON.stringify(result));
  if (!result.passed) process.exitCode = 1;
} catch (error) {
  console.error(error.message);
  await writeFile('/reports/accessibility-failure.txt', error.message + '\n');
  process.exitCode = 1;
}

import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFile, writeFile } from 'node:fs/promises';

const require = createRequire('/usr/local/lib/node_modules/@axe-core/cli/package.json');
const { Builder, By, Key, until, logging } = require('selenium-webdriver');
const chrome = require('selenium-webdriver/chrome');
const prefs = new logging.Preferences();
prefs.setLevel(logging.Type.BROWSER, logging.Level.ALL);
const options = new chrome.Options().setChromeBinaryPath('/usr/bin/chromium')
  .addArguments('--headless=new', '--no-sandbox', '--disable-dev-shm-usage', '--window-size=1280,900')
  .setLoggingPrefs(prefs);
let driver;
const checks = [];
const record = async (name, detail) => { checks.push({ name, passed: true, detail }); };
const flag = async name => writeFile(`/reports/${name}.json`, JSON.stringify({ at: new Date().toISOString() }));
async function waitFlag(name) {
  const deadline = Date.now() + 90000;
  while (Date.now() < deadline) {
    try { await readFile(`/reports/${name}.json`); return; } catch { await new Promise(resolve => setTimeout(resolve, 250)); }
  }
  throw new Error(`Timed out waiting for ${name}.`);
}
async function cards() {
  await driver.wait(async () => (await driver.findElements(By.css('article.property-card'))).length === 3, 20000);
}
const photo = () => driver.findElement(By.css('article.property-card .property-image img'));
let passed = false;
try {
  driver = await new Builder().forBrowser('chrome').setChromeOptions(options)
    .setChromeService(new chrome.ServiceBuilder('/usr/bin/chromedriver')).build();
  await driver.get('http://client:8080/');
  await cards();
  const initialImage = await photo();
  const originalAlt = await initialImage.getAttribute('alt');
  const originalUrl = await initialImage.getAttribute('src');
  const timeOrigin = await driver.executeScript('return performance.timeOrigin');
  await record('Initial cards', { count: 3 });
  await flag('browser-ready');

  await waitFlag('database-stopped');
  const select = await driver.findElement(By.id('min-price'));
  await select.sendKeys(Key.ARROW_DOWN, Key.ESCAPE);
  assert.equal(await select.getAttribute('value'), '500000', 'The keyboard must actually change the filter.');
  const alert = await driver.wait(until.elementLocated(By.css('[role="alert"]')), 20000);
  assert.match(await alert.getText(), /Service Temporarily Unavailable/);
  assert.equal(await driver.findElement(By.css('h1')).getText(), 'Featured Real Estate');
  assert.equal((await driver.findElements(By.css('form[role="search"] select'))).length, 2);
  assert.equal((await driver.findElements(By.css('article.property-card'))).length, 0);
  await writeFile('/reports/database-offline.png', await driver.takeScreenshot(), 'base64');
  await record('Database outage retains page and labeled filters', { alert: 'Service Temporarily Unavailable', staleCards: 0 });
  await flag('browser-outage-checked');

  await waitFlag('database-restored');
  let found = false;
  for (let i = 0; i < 25; i++) {
    await driver.actions().sendKeys(Key.TAB).perform();
    const focused = await driver.switchTo().activeElement();
    if ((await focused.getText()) === 'Retry Connection') { found = true; break; }
  }
  assert.ok(found, 'Retry Connection must be reachable with Tab.');
  await driver.actions().sendKeys(Key.ENTER).perform();
  await cards();
  assert.equal((await driver.findElements(By.css('[role="alert"]'))).length, 0);
  assert.equal(await driver.executeScript('return performance.timeOrigin'), timeOrigin, 'Recovery must not reload the page.');
  await record('Keyboard retry restores cards without reload', { count: 3, documentUnchanged: true });
  await flag('browser-recovery-checked');

  await waitFlag('image-broken');
  await driver.navigate().refresh();
  await cards();
  await driver.wait(async () => (await (await photo()).getAttribute('src')).startsWith('data:image/svg+xml,'), 20000);
  const fallback = await photo();
  const source = await fallback.getAttribute('src');
  assert.match(decodeURIComponent(source), /Property Photo Unavailable/);
  assert.equal(await fallback.getAttribute('alt'), originalAlt);
  assert.equal(await fallback.getAccessibleName(), originalAlt);
  const descriptionId = await fallback.getAttribute('aria-describedby');
  assert.ok(descriptionId);
  assert.match(await driver.findElement(By.id(descriptionId)).getAttribute('textContent'), /unavailable/i);
  const geometry = await driver.executeScript('const boxes=[...document.querySelectorAll("article .property-image")].map(e=>e.getBoundingClientRect());const r=boxes[0];return {width:r.width,height:r.height,neighborHeights:boxes.slice(1).map(b=>b.height),loaded:document.querySelector("article .property-image img").naturalWidth>0}');
  assert.ok(geometry.loaded && geometry.width > 0 && geometry.height > 0);
  assert.ok(Math.abs(geometry.width / geometry.height - 16 / 9) < 0.03);
  assert.ok(geometry.neighborHeights.every(height => Math.abs(height - geometry.height) < 1), 'The fallback must preserve neighboring card alignment.');
  await writeFile('/reports/broken-image-fallback.png', await driver.takeScreenshot(), 'base64');
  await record('Broken photo renders the SVG fallback with its original description', { ...geometry, originalAltPreserved: true });
  await flag('browser-image-checked');

  await waitFlag('image-restored');
  await driver.navigate().refresh();
  await cards();
  await driver.wait(async () => (await (await photo()).getAttribute('src')) === originalUrl, 20000);
  await driver.wait(async () => driver.executeScript('const i=document.querySelector("article .property-image img");return i.complete && i.naturalWidth>0'), 20000);
  assert.equal(await (await photo()).getAttribute('alt'), originalAlt);
  await record('Original photo URL and rendered image restored', { restored: true });
  const entries = await driver.manage().logs().get(logging.Type.BROWSER);
  const uncaught = entries.filter(entry => /Uncaught|Unhandled/i.test(entry.message));
  assert.equal(uncaught.length, 0);
  await record('No unhandled browser errors during controlled faults', { unhandledErrors: 0 });
  passed = true;
} catch (error) {
  checks.push({ name: 'Browser drill failure', passed: false, message: error.message });
  try { await writeFile('/reports/browser-failure.png', await driver.takeScreenshot(), 'base64'); } catch { /* Browser may have failed to start. */ }
  process.exitCode = 1;
} finally {
  await writeFile('/reports/browser-resilience.json', JSON.stringify({ checkedAt: new Date().toISOString(), passed,
    scope: 'Automated Chromium/WebDriver on isolated classroom containers; not a human screen-reader or participant session.', checks }, null, 2) + '\n');
  if (driver) await driver.quit();
}

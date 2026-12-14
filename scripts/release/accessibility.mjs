import { mkdir, writeFile, readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { createRequire } from 'node:module'
import lighthouse from 'lighthouse'
import { launchBrowser, localPage, activate } from './browser.mjs'
import { evaluateAccessibility } from './criteria.mjs'

const option = name => process.argv[process.argv.indexOf(name) + 1]
const base = option('--base')
const out = resolve(option('--out'))
const controlled = process.argv.includes('--controlled-label-failure')
const require = createRequire(import.meta.url)
const axeSource = await readFile(require.resolve('axe-core/axe.min.js'), 'utf8')
const routes = controlled ? ['/services'] : ['/', '/listings', '/services']
const checks = []
let browser
await mkdir(out, { recursive: true })
try {
  browser = await launchBrowser()
  for (const route of routes) {
    const page = await localPage(browser, base)
    const url = new URL(route, base).href
    const name = route === '/' ? 'home' : route.slice(1)
    const lh = await lighthouse(url, { output: 'json', logLevel: 'error', maxWaitForLoad: 30000, formFactor: 'desktop',
      screenEmulation: { mobile: false, width: 1280, height: 900, deviceScaleFactor: 1, disabled: false },
      throttlingMethod: 'provided' }, undefined, page)
    if (!lh?.lhr) throw new Error('LIGHTHOUSE_EXECUTION_FAILED')
    await writeFile(resolve(out, `${name}-lighthouse.json`), JSON.stringify(lh.lhr, null, 2) + '\n')
    await page.goto(url, { waitUntil: 'networkidle0' })
    if (route === '/services') {
      await activate(page, 'button[aria-label^="Request a booking for"]')
      await page.waitForSelector('#client_email')
      if (controlled) await page.$eval('label[for="client_email"]', label => label.remove())
    }
    await page.addScriptTag({ content: axeSource })
    const axe = await page.evaluate(async () => window.axe.run(document, { resultTypes: ['violations', 'passes', 'incomplete', 'inapplicable'] }))
    await writeFile(resolve(out, `${name}-axe.json`), JSON.stringify(axe, null, 2) + '\n')
    await page.screenshot({ path: resolve(out, `${name}.png`), fullPage: true })
    const result = evaluateAccessibility(axe, lh.lhr, url)
    checks.push({ route, lighthouseState: 'initial page', axeState: route === '/services' ? 'booking form open' : 'initial page', controlledLabelRemoval: controlled, ...result })
    await page.close()
  }
  const passed = checks.every(check => check.passed)
  await writeFile(resolve(out, 'summary.json'), JSON.stringify({ passed, browser: await browser.version(), checkedAt: new Date().toISOString(), checks,
    scope: 'Real automated browser checks; incomplete rules and screen-reader usability require human review.' }, null, 2) + '\n')
  for (const check of checks) console.log(`${check.passed ? 'PASS' : 'FAIL'} a11y ${check.route}: Lighthouse ${check.lighthouseAccessibility}; axe critical ${check.axeCriticalViolations}; incomplete ${check.axeIncomplete.length}`)
  if (!passed) throw new Error('A11Y_GATE_FAILED')
} catch (error) {
  console.error(error.message)
  await writeFile(resolve(out, 'failure.txt'), error.message + '\n')
  process.exitCode = 1
} finally { if (browser) await browser.close() }

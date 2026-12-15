import assert from 'node:assert/strict'
import { mkdir, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { launchBrowser, localPage, activate } from './browser.mjs'
import { verifyBookingPersistence } from './criteria.mjs'

const option = name => process.argv[process.argv.indexOf(name) + 1]
const base = option('--base')
const fixture = option('--fixture')
const fixtureUrl = new URL(fixture)
if (fixtureUrl.protocol !== 'http:' || fixtureUrl.hostname !== '127.0.0.1' || fixtureUrl.pathname !== '/' || fixtureUrl.search || fixtureUrl.hash) throw new Error('FIXTURE_LOOPBACK_ONLY')
const testDate = process.env.RELEASE_TEST_DATE
if (!/^\d{4}-\d{2}-\d{2}$/.test(testDate ?? '')) throw new Error('RELEASE_TEST_DATE_REQUIRED')
const chosenService = { id: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb6', title: 'Fictional plumbing review' }
const out = resolve(option('--out'))
await mkdir(out, { recursive: true })
const checks = []
let browser
let page
const state = async () => {
  const response = await fetch(new URL('/_release-state', fixture), { redirect: 'error', signal: AbortSignal.timeout(5000) })
  assert.equal(response.status, 200, 'Fixture state must be available.')
  return response.json()
}
const record = (name, detail) => checks.push({ name, passed: true, detail })
try {
  browser = await launchBrowser()
  page = await localPage(browser, base)
  const errors = []
  page.on('pageerror', error => errors.push(error.message))
  await page.goto(new URL('/listings', base).href, { waitUntil: 'networkidle0' })
  await page.waitForSelector('#listing-results article')
  const initial = await page.$$eval('#listing-results article', cards => cards.length)
  assert.equal(initial, 5, 'Expected the five repository listing fixtures.')
  await page.select('select[id$="-city"]', 'Demo Grove')
  await page.select('select[id$="-price"]', '600000')
  await activate(page, 'form button[type="submit"]')
  await page.waitForFunction(() => document.querySelector('#listing-results [role="status"]')?.textContent !== '5 of 5 listings shown.')
  const filtered = await page.$$eval('#listing-results article', cards => cards.map(card => card.textContent))
  assert.ok(filtered.length > 0 && filtered.length < initial, 'The filters must reduce the listing set.')
  assert.ok(filtered.every(text => text.includes('Demo Grove')), 'Every result must match the selected city.')
  assert.deepEqual(await page.$$eval('#listing-results article h3', headings => headings.map(heading => heading.textContent)),
    ['101 Imaginary Garden Lane'], 'City and maximum price must both match the repository fixtures.')
  record('Listing filters', { before: initial, after: filtered.length, city: 'Demo Grove', maximumPrice: 600000 })
  await activate(page, 'form button[type="button"]')
  await page.waitForFunction(() => document.querySelectorAll('#listing-results article').length === 5)
  record('Listing reset', { count: 5 })

  await page.goto(new URL('/', base).href, { waitUntil: 'networkidle0' })
  await activate(page, 'a[href="/services"]')
  await page.waitForSelector('button[aria-label^="Request a booking for"]')
  assert.equal(await page.$$eval('[aria-label="Available services"] article', cards => cards.length), 3)
  const before = await state()
  await activate(page, `button[aria-label="Request a booking for ${chosenService.title}"]`)
  await page.waitForFunction(() => document.activeElement?.id === 'booking-heading')
  assert.equal(await page.$eval('#booking-heading', heading => heading.textContent), 'Request a booking: ' + chosenService.title)
  await page.keyboard.press('Tab')
  assert.equal(await page.evaluate(() => document.activeElement?.id), 'client_email')
  record('Keyboard opens booking form', { focusedField: 'client_email' })
  await activate(page, 'form button[type="submit"]')
  await page.waitForSelector('#client_email[aria-invalid="true"]')
  assert.equal(await page.evaluate(() => document.activeElement?.id), 'client_email')
  assert.deepEqual(await state(), before, 'Invalid form must not create a booking.')
  record('Invalid input', { persistedRows: 0, firstErrorFocused: true })

  await page.type('#client_email', 'release-browser@example.test')
  await page.$eval('#requested_date', (input, date) => {
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set
    setter.call(input, date)
    input.dispatchEvent(new Event('input', { bubbles: true }))
    input.dispatchEvent(new Event('change', { bubbles: true }))
  }, testDate)
  await page.type('#notes', 'Fictional release-gate appointment request.')
  const responsePromise = page.waitForResponse(response => response.url() === new URL('/api/bookings', base).href && response.request().method() === 'POST')
  await activate(page, 'form button[type="submit"]')
  const response = await responsePromise
  assert.equal(response.status(), 201, 'Browser booking must reach the actual Next route.')
  assert.deepEqual(JSON.parse(response.request().postData()), {
    service_id: chosenService.id, client_email: 'release-browser@example.test', requested_date: testDate,
    notes: 'Fictional release-gate appointment request.',
  }, 'The browser must request the selected service using the exact booking contract.')
  assert.deepEqual(await response.json(), { message: 'Booking request submitted.' })
  await page.waitForFunction(() => document.activeElement?.getAttribute('role') === 'status' && document.activeElement.textContent === 'Booking request submitted.')
  await page.screenshot({ path: resolve(out, 'booking-receipt.png'), fullPage: true })
  const after = await state()
  verifyBookingPersistence(before, after)
  record('Browser booking persisted', { status: 201, serviceId: chosenService.id, serviceTitle: chosenService.title, addedRows: 1, matchingFixtureRows: 1, receiptFocused: true })
  assert.ok(!(await page.content()).includes('release-browser@example.test'), 'Receipt must not expose contact details.')

  await page.setViewport({ width: 390, height: 844 })
  await page.reload({ waitUntil: 'networkidle0' })
  await page.waitForSelector('[aria-label="Available services"] article')
  const dimensions = await page.evaluate(() => ({ viewport: innerWidth, scroll: document.documentElement.scrollWidth }))
  assert.ok(dimensions.scroll <= dimensions.viewport, 'The 390px page must not overflow horizontally.')
  await page.screenshot({ path: resolve(out, 'services-390.png'), fullPage: true })
  record('Narrow reflow', dimensions)
  assert.deepEqual(errors, [], 'Core flow must not raise page errors.')
  await writeFile(resolve(out, 'summary.json'), JSON.stringify({ passed: true, browser: await browser.version(), checkedAt: new Date().toISOString(), checks,
    scope: 'Actual browser, production Next server and disposable PostgreSQL. Local synthetic Auth/transport; no hosted writes.' }, null, 2) + '\n')
  console.log(`CORE_FLOW_PASS: ${checks.length} checks; real browser and persisted disposable booking.`)
} catch (error) {
  console.error(error.message)
  await writeFile(resolve(out, 'failure.txt'), error.message + '\n')
  await writeFile(resolve(out, 'summary.json'), JSON.stringify({ passed: false, checks, reason: error.message }, null, 2) + '\n')
  if (page) await page.screenshot({ path: resolve(out, 'failure.png'), fullPage: true }).catch(() => {})
  process.exitCode = 1
} finally { if (browser) await browser.close() }

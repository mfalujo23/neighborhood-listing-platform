import puppeteer from 'puppeteer-core'
import { access } from 'node:fs/promises'

export async function launchBrowser() {
  let executablePath
  for (const candidate of [process.env.CHROME_PATH, 'C:/Program Files/Google/Chrome/Application/chrome.exe', '/usr/bin/google-chrome', '/usr/bin/chromium']) {
    if (!candidate) continue
    try { await access(candidate); executablePath = candidate; break } catch { /* Try the next installed browser. */ }
  }
  if (!executablePath) throw new Error('CHROME_EXECUTABLE_REQUIRED')
  return puppeteer.launch({ executablePath, headless: true, timeout: 30000,
    args: ['--disable-background-networking', '--disable-component-update', '--no-first-run', '--disable-default-apps', '--disable-sync', ...(process.platform === 'linux' ? ['--no-sandbox'] : [])],
  })
}
export async function localPage(browser, base) {
  const origin = new URL(base)
  if (origin.protocol !== 'http:' || origin.hostname !== '127.0.0.1' || origin.pathname !== '/' || origin.search || origin.hash) throw new Error('BROWSER_LOOPBACK_ONLY')
  const page = await browser.newPage()
  page.setDefaultTimeout(15000)
  await page.setViewport({ width: 1280, height: 900 })
  await page.setRequestInterception(true)
  page.on('request', request => {
    const url = new URL(request.url())
    if (url.origin === origin.origin || ['data:', 'about:', 'blob:'].includes(url.protocol)) request.continue()
    else request.abort('blockedbyclient')
  })
  return page
}
export async function activate(page, selector) {
  await page.waitForSelector(selector, { visible: true })
  await page.focus(selector)
  await page.keyboard.press('Enter')
}

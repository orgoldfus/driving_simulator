import { chromium } from 'playwright-core'
import { createServer } from 'vite'
import assert from 'node:assert/strict'
const server = await createServer({ server: { host: '127.0.0.1', port: 0 }, logLevel: 'error' })
await server.listen()
const browser = await chromium.launch({ channel: 'chrome' })
try {
  const page = await browser.newPage({ viewport: { width: 1366, height: 768 } })
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text())
  })
  await page.goto(server.resolvedUrls.local[0] + '?bench&seed=17')
  assert.equal(await page.inputValue('#startPoint'), 'tel-aviv')
  await page.selectOption('#startPoint', '')
  await page.selectOption('#destination', 'school')
  await page.selectOption('#startPoint', 'tel-aviv')
  assert.equal(await page.inputValue('#destination'), '')
  await page.selectOption('#destination', 'meir')
  await page.click('[data-action=start]')
  await page.waitForFunction(() => window.driveDiagnostics?.().status === 'driving', null, { timeout: 60000 })
  const state = () => page.evaluate(() => window.driveDiagnostics())
  console.log(await state())
  await page.screenshot({ path: '/tmp/ta-start.jpg' })
  await page.keyboard.down('w')
  await page.waitForFunction(() => window.driveDiagnostics().z > 64, null, { timeout: 60000 })
  await page.keyboard.up('w')
  await page.waitForFunction(() => window.driveDiagnostics().z > 78)
  await page.screenshot({ path: '/tmp/ta-drive.jpg' })
  await page.waitForFunction(() => window.driveDiagnostics().z > 110, null, { timeout: 15000 })
  await page.keyboard.down('Space')
  await page.screenshot({ path: '/tmp/ta-square.jpg' })
  console.log(await state())
  assert.deepEqual(errors, [])
  assert.equal((await state()).status, 'driving')
} finally {
  await browser.close()
  await server.close()
}

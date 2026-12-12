// Capture the production launcher and drive views using a temporary browser profile.
import { mkdir } from 'node:fs/promises'
import { join } from 'node:path'
import { chromium } from 'playwright-core'
import { preview } from 'vite'

const out = process.env.CAPTURE_DIR ?? 'docs/verification'
const requested = process.argv.slice(2)
const server = await preview({ preview: { host: '127.0.0.1', port: 0 }, logLevel: 'error' })
let browser
try {
  await mkdir(out, { recursive: true })
  browser = await chromium.launch(process.env.CHROME_PATH
    ? { executablePath: process.env.CHROME_PATH }
    : { channel: 'chrome' })
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } })
  const errors = []
  page.on('pageerror', e => errors.push(e.message))
  page.on('console', m => {
    if (m.type() === 'error') errors.push(m.text())
  })
  await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/?bench&seed=7`)
  await page.locator('label:has(input[name="scenario"][value="free"])').click()
  const districts = await page.locator('select[name="startPoint"] option').evaluateAll(
    options => options.map(option => option.value).filter(Boolean))
  for (const name of requested.length ? requested : districts) {
    if (!districts.includes(name)) throw new Error('Unknown start point ' + name)
    await page.selectOption('select[name="startPoint"]', name)
    await page.locator('[data-action="start"]').click()
    await page.waitForFunction(() => window.driveDiagnostics?.()?.tick > 5)
    await page.screenshot({ path: join(out, name + '.png') })
    console.log('Captured', name)
    await page.locator('[data-action="pause"]').click()
    await page.locator('[data-action="new"]').click()
  }
  if (errors.length) throw new Error(errors.join('\n'))
} finally {
  await browser?.close()
  await server.close()
}

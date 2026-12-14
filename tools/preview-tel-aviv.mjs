// Visual regression viewpoints. Only alter the spawn in the isolated test server.
import { chromium } from 'playwright-core'
import { createServer } from 'vite'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
let spawn
const server = await createServer({
  server: { host: '127.0.0.1', port: 0 },
  logLevel: 'error',
  plugins: [
    {
      name: 'city-preview',
      transform(src, id) {
        if (id.endsWith('/content/tel-aviv.ts'))
          return src.replace(/export const start = .*?\n/, 'export const start = ' + JSON.stringify(spawn) + '\n')
      },
    },
  ],
})
await server.listen()
const browser = await chromium.launch({ channel: 'chrome' })
try {
  for (const [label, x, z, heading] of [
    ['pinsker', -81.13, 269.09, -2.35],
    ['ben-gurion', 319.04, -365.38, 2.12],
    ['tchernichovsky', -228.07, 740.96, -2.75],
    ['frishman', 92, -23, 1.58],
    ['chen', 558, 255, 3.14],
    ['ibn', 692, 108, 0],
    ['hayarkon', -300.7, -809, 0.51],
    ['king', 159, 564, 0.54],
    ['parking', 3, 47.15, 1.41],
    ['shutter', -20, -200, 2.43],
    ['avenue', -14, -9, 2.98],
  ]) {
    spawn = { x, z, heading, telAviv: true }
    server.moduleGraph.invalidateAll()
    const page = await browser.newPage({ viewport: { width: 1280, height: 720 } })
    page.on('pageerror', console.error)
    await page.goto(server.resolvedUrls.local[0] + '?bench&seed=17')
    await page.click('[data-action=start]')
    await page.waitForFunction(() => window.driveDiagnostics?.().tick >= 3)
    console.log(label, await page.evaluate(() => window.driveDiagnostics()))
    await page.screenshot({ path: join(process.env.CAPTURE_DIR ?? tmpdir(), label + '.jpg') })
    await page.close()
  }
} finally {
  await browser.close()
  await server.close()
}

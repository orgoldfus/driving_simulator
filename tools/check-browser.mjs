// Run against the normal production entry point with a temporary Chrome profile.
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { chromium } from 'playwright-core';
import { preview } from 'vite';

const benchmark = process.argv.includes('--bench');
const server = await preview({ preview: { host: '127.0.0.1', port: 0 }, logLevel: 'error' });
let browser;
let activeCase = 'launcher';
let page;
try {
  browser = await chromium.launch(process.env.CHROME_PATH
    ? { executablePath: process.env.CHROME_PATH }
    : { channel: 'chrome' });
  page = await browser.newPage({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 });
  page.setDefaultTimeout(15000);
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  // WebGL shader compilation failures can leave the UI running over a blank road.
  page.on('console', message => {
    if (message.type() === 'error' && /WebGLProgram|Shader Error/.test(message.text())) errors.push(message.text());
  });
  const action = name => page.locator(`[data-action="${name}"]`);
  const waitDriving = () => page.waitForFunction(() => window.driveDiagnostics?.().status === 'driving');
  const select = (name, value) => page.locator(`label:has(input[name="${name}"][value="${value}"])`).click();
  const start = async (mode, transmission) => {
    activeCase = [await page.locator('html').getAttribute('lang'), mode, transmission].join(' / ');
    await select('scenario', mode);
    await select('transmission', transmission);
    await action('start').click();
    await waitDriving();
  };
  const capture = async name => {
    if (!process.env.CAPTURE_DIR) return;
    await mkdir(process.env.CAPTURE_DIR, { recursive: true });
    await page.screenshot({ path: join(process.env.CAPTURE_DIR, name + '.png') });
  };
  const checkDriverControls = async () => {
    const state = () => page.evaluate(() => window.driveDiagnostics());
    const signal = (direction, lit) => page.waitForFunction(([direction, lit]) => {
      const indicator = document.querySelector('.turn-signals')?.dataset;
      return indicator?.direction === direction && (lit === null || indicator.lit === String(lit));
    }, [direction, lit]);
    await page.keyboard.down('w');
    await page.keyboard.down('q');
    await page.waitForFunction(() => Math.abs(window.driveDiagnostics().lookYaw + Math.PI / 4) < .03);
    await page.waitForFunction(() => Number(document.querySelector('.speed-value').textContent) >= 2);
    await page.keyboard.up('w');
    await page.keyboard.up('q');
    await page.keyboard.down('Space');
    await page.waitForFunction(() => Math.abs(window.driveDiagnostics().lookYaw) < .03);
    await page.keyboard.press('z');
    await signal('left', true);
    await signal('left', false);
    await page.keyboard.press('x');
    await signal('right', true);
    await page.keyboard.press('x');
    await signal('off', null);
    await page.keyboard.press('z');
    await signal('left', true);
    await page.keyboard.down('e');
    await page.waitForFunction(() => Math.abs(window.driveDiagnostics().lookYaw - Math.PI / 4) < .03);
    await page.keyboard.press('Escape');
    await action('resume').waitFor();
    await page.keyboard.up('e');
    await page.keyboard.up('Space');
    await action('resume').click();
    await waitDriving();
    await page.waitForFunction(() => Math.abs(window.driveDiagnostics().lookYaw) < .03);
    await signal('left', null);
    const before = await state();
    await action('pause').click();
    await action('retry').click();
    await waitDriving();
    await signal('off', null);
    assert((await state()).tick < before.tick);
  };
  await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/?bench&seed=17`);
  await page.locator('h1').waitFor();

  if (benchmark) {
    await start('rain', 'automatic');
    await page.keyboard.down('Space');
    await page.waitForTimeout(2500);
    const captures = [];
    for (let run = 1; run <= 3; run++) {
      await page.keyboard.up('Space');
      await action('pause').click();
      await action('retry').click();
      await waitDriving();
      // Drive the approach, then hold the car before the red signal and crossing.
      // NPC traffic, signal phases, pedestrians, mirrors and rain continue for the minute.
      await page.evaluate(() => {
        window.wiperResponse = new Promise(resolve => {
          function key(event) {
            if (event.code !== 'KeyV') return;
            window.removeEventListener('keydown', key, true);
            const sent = performance.now();
            function observe() {
              if (!document.querySelector('.wiper-indicator').hidden) resolve(performance.now() - sent);
              else requestAnimationFrame(observe);
            }
            requestAnimationFrame(observe);
          }
          window.addEventListener('keydown', key, true);
        });
      });
      const measurement = page.evaluate(async () => {
        const begin = window.driveDiagnostics();
        const intervals = [];
        await new Promise(resolve => {
          let start, previous;
          function frame(now) {
            if (start === undefined) start = now;
            if (previous !== undefined) intervals.push(now - previous);
            previous = now;
            if (now - start >= 60000) resolve();
            else requestAnimationFrame(frame);
          }
          requestAnimationFrame(frame);
        });
        const end = window.driveDiagnostics();
        const elapsed = intervals.reduce((sum, ms) => sum + ms, 0);
        intervals.sort((a, b) => a - b);
        const pct = p => Number(intervals[Math.ceil(p * intervals.length) - 1].toFixed(2));
        const worldCanvas = [...document.querySelectorAll('canvas')].find(canvas => canvas.getContext('webgl2'));
        const gl = worldCanvas?.getContext('webgl2');
        const info = gl?.getExtension('WEBGL_debug_renderer_info');
        return { begin, end, elapsedMs: Math.round(elapsed), frames: intervals.length,
          fps: Math.round(intervals.length / elapsed * 10000) / 10,
          within20ms: Math.round(1000 * intervals.filter(ms => ms <= 20).length / intervals.length) / 10,
          medianMs: pct(.5), p95Ms: pct(.95), p99Ms: pct(.99), worstMs: pct(1),
          internalSize: [worldCanvas?.width, worldCanvas?.height],
          gpu: info && gl.getParameter(info.UNMASKED_RENDERER_WEBGL) };
      });
      assert.equal(await page.locator('.wiper-indicator').isVisible(), false);
      await page.keyboard.press('v');
      const initialX = await page.evaluate(() => window.driveDiagnostics().x);
      await page.keyboard.down('w');
      await page.waitForFunction(startX => window.driveDiagnostics().x > startX + 8, initialX);
      await page.keyboard.up('w');
      await page.keyboard.down('Space');
      const result = await measurement;
      result.keyToWiperHudMs = await page.evaluate(async () => Math.round(await window.wiperResponse * 10) / 10);
      assert.equal(result.end.status, 'driving');
      assert(result.end.x > result.begin.x + 8);
      assert(result.end.vehicles > 0 && result.end.pedestrians > 0);
      captures.push(result);
      console.log(JSON.stringify({ run, ...result }));
    }
    assert(captures.every(c => c.end.tick > c.begin.tick));
  } else {
    await capture('launcher');
    for (const locale of ['en', 'he']) {
      if (locale === 'he') await action('locale').click();
      assert.equal(await page.locator('html').getAttribute('lang'), locale);
      for (const mode of ['roundabout', 'parking', 'intersection', 'rain', 'free']) {
        for (const transmission of ['automatic', 'manual']) {
          await start(mode, transmission);
          const postedLimits = { roundabout: 40, parking: 30, intersection: 30, rain: 50 };
          if (mode in postedLimits) {
            assert.equal(await page.locator('.limit-indicator').textContent(), String(postedLimits[mode]));
          }
          const map = page.locator('.minimap');
          assert(await map.isVisible());
          const mapHasColor = rgb => map.evaluate((canvas, [r, g, b]) => {
            const pixels = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data;
            for (let i = 0; i < pixels.length; i += 4) {
              if (pixels[i] === r && pixels[i + 1] === g && pixels[i + 2] === b) return true;
            }
            return false;
          }, rgb);
          assert(await mapHasColor([69, 198, 255]), 'missing player arrow');
          if (mode === 'free') {
            await page.locator('.drive-screen select[name="destination"]').selectOption('dizengoff');
            await page.locator('.navigation').waitFor();
            assert(await mapHasColor([255, 207, 83]), 'missing route');
            assert(await mapHasColor([255, 171, 98]), 'missing destination');
          }
          if (locale === 'en' && transmission === 'automatic') await capture(mode);
          if (transmission === 'manual') await page.keyboard.press('1');
          await page.keyboard.down('w');
          await page.waitForFunction(() => Number(document.querySelector('.speed-value')?.textContent) >= 2);
          await page.keyboard.up('w');
          const initialWipers = await page.locator('.wiper-indicator').isVisible();
          await page.keyboard.press('v');
          await page.locator('.wiper-indicator').waitFor({ state: initialWipers ? 'hidden' : 'visible' });
          await action('pause').click();
          const paused = await page.evaluate(() => window.driveDiagnostics().tick);
          await page.waitForTimeout(110);
          assert.equal(await page.evaluate(() => window.driveDiagnostics().tick), paused);
          await action('new').click();
          await page.locator('h1').waitFor();
        }
      }
      console.log(`Passed all ten ${locale} scenario/transmission starts, movement, wipers, pause and new drive.`);
      await start('roundabout', 'automatic');
      await checkDriverControls();
      console.log(`Passed ${locale} keyboard glances, signal selection and blinking, pause, resume and reset.`);
      await page.keyboard.down('w');
      await page.waitForFunction(() => window.driveDiagnostics().status === 'crashed');
      await page.keyboard.up('w');
      const crash = await page.evaluate(() => window.driveDiagnostics());
      await action('retry').click();
      await waitDriving();
      const reset = await page.evaluate(() => window.driveDiagnostics());
      assert(reset.tick < crash.tick && reset.z > crash.z + 5);
      await action('pause').click();
      await action('new').click();
      console.log(`Passed ${locale} crash and same-approach retry.`);
    }
    await action('locale').click();
    await start('roundabout', 'automatic');
    await page.keyboard.down('w');
    await page.evaluate(() => window.dispatchEvent(new Event('blur')));
    await action('resume').waitFor();
    await page.keyboard.up('w');
    await action('resume').click();
    await waitDriving();
    await action('pause').click();
    await action('retry').click();
    await waitDriving();
    assert((await page.evaluate(() => window.driveDiagnostics().tick)) < 120);
    console.log('Passed focus loss, explicit resume and retry.');
  }
  assert.deepEqual(errors, []);
} catch (error) {
  const state = await page?.evaluate(() => ({
    diagnostic: window.driveDiagnostics?.(),
    speed: document.querySelector('.speed-value')?.textContent,
    gear: document.querySelector('.gear-indicator')?.textContent,
    dialog: document.querySelector('dialog')?.innerText,
  })).catch(() => undefined);
  console.error('Failed browser check', activeCase, state);
  throw error;
} finally {
  await browser?.close();
  await server.close();
}

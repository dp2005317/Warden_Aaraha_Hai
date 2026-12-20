import assert from 'node:assert/strict'
import { chromium } from 'playwright'

const browser = await chromium.launch({
  channel: 'chrome',
  headless: true,
  args: ['--enable-unsafe-swiftshader'],
})
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } })
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text())
  })
  const click = (name) => page.getByRole('button', { name, exact: true }).first().click({ timeout: 50000 })
  await page.goto(process.env.TEST_SERVER || 'http://127.0.0.1:5173/')
  await page.waitForSelector('video')
  await page.keyboard.press('Escape')
  await click('Settings')
  await click('Low')
  await click('Done')
  await page.reload()
  await page.waitForSelector('video')
  await page.keyboard.press('Escape')
  await click('Practice')
  await click('Hard')
  await click('Start practice')
  await page.waitForSelector('.lockHint')
  await page.mouse.click(650, 355)
  await page.waitForFunction(() => !!document.pointerLockElement)
  await page.keyboard.press('Escape')
  await page.waitForSelector('.pause')
  await page.waitForTimeout(650)
  const clock = () => page.locator('.pause .eyebrow').innerText()
  const frozen = await clock()
  await page.waitForTimeout(2500)
  assert.equal(await clock(), frozen)
  await click('Resume')
  await page.waitForSelector('.pause', { state: 'detached' })
  console.log('Resumed', frozen)
  const started = Date.now()
  await page.getByRole('heading', { name: /Warden wins/i }).waitFor({ timeout: 98000 })
  const elapsed = (Date.now() - started) / 1000
  console.log('Warden wins after', elapsed, 'seconds since resume')
  assert(elapsed > 84 && elapsed < 94)
  assert((await page.locator('body').innerText()).toLowerCase().includes('time ran out'))
  assert.equal(await page.locator('video').count(), 0)
  assert(!/honest visions|original beat|play now/i.test(await page.locator('body').innerText()))
  await page.waitForTimeout(550)
  await page.screenshot({ path: '/tmp/warden-result-new.jpg' })
  const film = page.locator('video[src="/videos/outro.mp4"]')
  await film.waitFor({ timeout: 5000 })
  assert(Date.now() - started - elapsed * 1000 > 2500)
  await page.waitForFunction(() => document.querySelector('video')?.currentTime > 1)
  const info = await film.evaluate((v) => ({ duration: v.duration, paused: v.paused, muted: v.muted }))
  console.log('Outro', info)
  assert(!info.paused && Math.abs(info.duration - 16.8) < 0.1)
  await page.screenshot({ path: '/tmp/warden-outro-new.jpg' })
  await page.waitForSelector('nav', { timeout: 22000 })
  assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem('room207.settings')).preset), 0)
  assert.deepEqual(errors, [])
  console.log('Menu restored and graphics preferences retained.')
} finally {
  await browser.close()
}

import assert from 'node:assert/strict'
import { chromium } from 'playwright'
const url = process.env.TEST_SERVER || 'http://127.0.0.1:5186'
const browser = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-swiftshader'] })
try {
  for (const mode of ['touch', 'denied', 'standalone', 'desktop']) {
    const phone = mode !== 'desktop'
    const page = await browser.newPage({
      viewport: { width: 844, height: 390 },
      hasTouch: phone,
      isMobile: phone,
    })
    const errors = []
    page.on('pageerror', (e) => errors.push(e.message))
    await page.addInitScript((mode) => {
      if (mode === 'standalone') Object.defineProperty(navigator, 'standalone', { value: true })
      const enter = Element.prototype.requestFullscreen
      window.attempts = 0
      Element.prototype.requestFullscreen = function (opts) {
        window.attempts++
        return mode === 'denied' ? Promise.reject(new DOMException('Blocked')) : enter.call(this, opts)
      }
    }, mode)
    await page.goto(url)
    const skip = page.getByRole('button', { name: /Skip intro/i })
    if (phone) await skip.tap()
    else await skip.click()
    await page.waitForSelector('nav')
    if (mode === 'touch' || mode === 'desktop') {
      await page.waitForFunction(() => document.fullscreenElement === document.documentElement, undefined, {
        timeout: 3500,
      })
      const manifest = await page.evaluate(
        async () => await (await fetch(document.querySelector('link[rel=manifest]').href)).json(),
      )
      assert.equal(manifest.display, 'fullscreen')
      for (const icon of manifest.icons)
        assert.equal((await page.request.get(new URL(icon.src, url).href)).status(), 200)
      if (phone) await page.getByRole('button', { name: 'Settings', exact: true }).tap()
      else await page.getByRole('button', { name: 'Settings', exact: true }).click()
      const button = page.getByRole('button', { name: /Toggle fullscreen/i })
      if (phone) await button.tap()
      else await button.click()
      await page.waitForFunction(() => !document.fullscreenElement)
      if (phone) await page.getByRole('button', { name: 'Done', exact: true }).tap()
      else await page.getByRole('button', { name: 'Done', exact: true }).click()
    }
    const practice = page.getByRole('button', { name: 'Practice', exact: true })
    if (phone) await practice.tap()
    else await practice.click()
    await page.waitForSelector('form')
    assert.equal(await page.evaluate(() => window.attempts), mode === 'standalone' ? 0 : 1)
    assert(await page.evaluate(() => !document.fullscreenElement))
    assert.deepEqual(errors, [])
    console.log(mode, 'passed')
    await page.close()
  }
} finally {
  await browser.close()
}

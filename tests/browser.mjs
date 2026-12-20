import { chromium } from 'playwright'
import assert from 'node:assert/strict'
const browser = await chromium.launch({
  channel: 'chrome',
  headless: true,
  args: ['--enable-unsafe-swiftshader'],
})
try {
  const page = await browser.newPage({ viewport: { width: 1360, height: 765 } })
  const sleep = (t) => page.waitForTimeout(t)
  const issues = []
  page.on('pageerror', (e) => {
    issues.push(e)
    console.error(e.message.slice(0, 600))
  })
  page.on('console', (m) => {
    if (['error', 'warning'].includes(m.type)) console.log(m.type(), m.text().slice(0, 680))
  })
  const shot = async (name) => {
    await page.screenshot({ path: '/private/tmp/warden-' + name + '.jpg', quality: 89 })
    console.log(
      name,
      await page
        .locator('body')
        .innerText()
        .then((t) => t.slice(0, 320)),
    )
  }
  await page.goto(process.env.TEST_SERVER || 'http://localhost:5173/', { waitUntil: 'domcontentloaded' })
  await page.waitForSelector('video')
  await sleep(1700)
  console.log(
    'Video',
    await page.locator('video').evaluate((v) => [v.currentTime, v.paused, v.muted, v.duration]),
  )
  await page.keyboard.press('Escape')
  await page.waitForSelector('nav')
  await sleep(2200)
  await shot('title')
  const click = async (n) =>
    page.getByRole('button', { name: n, exact: true }).first().click({ timeout: 6500 })
  for (const name of ['Create room', 'Join room', 'How to play', 'Settings', 'Exit']) {
    await click(name)
    await sleep(550)
    await shot(name.replaceAll(' ', ''))
    if (name === 'How to play') {
      await click('Items')
      for (const item of ['Cigarette pack', 'Alcohol bottle', 'Tablet pouch']) {
        await page.locator('button.evidence').filter({ hasText: item }).click()
        await sleep(1350)
        await shot(item.replaceAll(' ', ''))
      }
    }
    await page.keyboard.press('Escape')
    await page.waitForSelector('nav')
  }
  await page.getByRole('button', { name: 'Practice', exact: true }).hover()
  await sleep(900)
  await shot('selection')
  await click('Practice')
  await sleep(760)
  await shot('practice')
  await page.getByRole('button', { name: 'Start practice' }).click({ timeout: 50000 })
  await sleep(2400)
  await shot('role')
  await sleep(4300)
  await shot('room')
  await page.mouse.click(686, 383)
  await sleep(1200)
  console.log('Locked', await page.evaluate(() => Boolean(document.pointerLockElement)))
  await page.keyboard.press('f')
  await sleep(850)
  await shot('torch')
  await page.keyboard.down('w')
  await sleep(1400)
  await page.keyboard.up('w')
  await sleep(500)
  await page.mouse.move(690, 524, { steps: 4 })
  await sleep(700)
  await shot('desk')
  await page.keyboard.press('Escape')
  await sleep(600)
  await shot('pause')
  assert.equal(issues.length, 0)
} finally {
  await browser.close()
}

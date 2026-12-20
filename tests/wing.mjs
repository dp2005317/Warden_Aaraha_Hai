import { chromium } from 'playwright'
import assert from 'node:assert/strict'
const browser = await chromium.launch({
  channel: 'chrome',
  headless: true,
  args: ['--enable-unsafe-swiftshader'],
})
try {
  const page = await browser.newPage({ viewport: { width: 1248, height: 702 } })
  const sleep = (t) => page.waitForTimeout(t)
  const errors = []
  page.on('pageerror', (e) => {
    console.log(e.message.slice(0, 500))
    errors.push(e)
  })
  page.on('console', (m) => {
    if (['error', 'warning'].includes(m.type)) console.log(m.type(), m.text().slice(0, 500))
  })
  const shot = async (n) => {
    await page.screenshot({ path: '/private/tmp/warden-' + n + '.jpg', quality: 90 })
    console.log(n, (await page.locator('body').innerText()).slice(0, 150))
  }
  const url = process.env.TEST_SERVER || 'http://localhost:5173'
  await page.goto(url)
  await page.waitForSelector('video')
  await page.keyboard.press('Escape')
  await page.waitForSelector('nav')
  const button = (n) => page.getByRole('button', { name: n, exact: true }).first()
  await button('Practice').click()
  await button('Start practice').click({ timeout: 50000 })
  await page.waitForSelector('.world canvas')
  await sleep(1200)
  await shot('reveal')
  await page.waitForSelector('.lockHint', { timeout: 30000 })
  await page.mouse.click(625, 352)
  await sleep(600)
  await shot('night')
  const data = async () =>
    await page.evaluate(async () => {
      const { latest, useSession } = await import(
        performance.getEntriesByType('resource').find((r) => r.name.includes('/src/stores/session.ts')).name
      )
      const s = latest()
      return { p: s.players.find((p) => p.id === useSession.getState().id), items: s.items }
    })
  const aim = async (x, y, z) => {
    const { p } = await data()
    const yaw = Math.atan2(p.x - x, p.z - z),
      pitch = Math.atan2(y - p.y - (p.crouch ? 1.02 : 1.62), Math.hypot(x - p.x, z - p.z))
    await page.evaluate(
      ({ yaw, pitch }) =>
        window.dispatchEvent(
          new MouseEvent('mousemove', { movementX: -yaw / 0.0021, movementY: -pitch / 0.0021 }),
        ),
      { yaw: yaw - p.yaw, pitch: pitch - p.pitch },
    )
    await sleep(450)
  }
  async function move(x, z) {
    for (let i = 0; i < 4; i++) {
      const { p } = await data()
      const d = Math.hypot(x - p.x, z - p.z)
      if (d < 0.15) return
      await aim(x, 1.62, z)
      await page.keyboard.down('w')
      await sleep(Math.max(25, Math.round(d * 370) - 10))
      await page.keyboard.up('w')
      await sleep(370)
    }
  }
  await aim(0, 1.2, 0.1)
  await shot('main-door')
  await page.keyboard.press('e')
  await sleep(900)
  await move(0.1, -0.52)
  await move(0.1, 1.55)
  await aim(1.89, 1.35, 2.95)
  await shot('hall')
  await move(1.89, 1.56)
  await aim(1.89, 1.35, 2.95)
  await page.keyboard.press('e')
  await sleep(950)
  await shot('open208')
  await move(1.89, 4.41)
  const { p, items } = await data()
  assert(p.z > 3.5)
  const item = items.find((i) => i.z > 3 && i.x > 0 && i.x < 3)
  await aim(item.x, item.y, item.z)
  await shot('wing-item')
  await page.keyboard.press('e')
  await sleep(680)
  assert.equal((await data()).items[item.id].owner, p.id)
  assert.equal(errors.length, 0)
} finally {
  await browser.close()
}

// Run against an isolated copy of the production client. Only the test clock and
// the carried item are staged. Door use and the AI catch take the normal paths.
import assert from 'node:assert/strict'
import { setTimeout as wait } from 'node:timers/promises'
import { chromium } from 'playwright'
import { hinge } from '../shared/scene.ts'
import { RULES } from '../shared/game.ts'

import { localGame } from './local-game.mjs'
const uhd = process.env.UHD === '1'
const server = await localGame()
let browser
try {
  browser = await chromium.launch({
    channel: 'chrome',
    headless: true,
    args: ['--enable-unsafe-swiftshader'],
  })
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } })
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  const click = (name) => page.getByRole('button', { name, exact: true }).first().click({ timeout: 50000 })
  const shot = (name) => page.screenshot({ path: '/tmp/warden-' + name + '.jpg', quality: 92 })
  await page.goto(server.base)
  await page.waitForSelector('video')
  await page.keyboard.press('Escape')
  await click('Practice')
  await click('Start practice')
  await page.waitForSelector('.lockHint')
  await page.mouse.click(640, 360)
  await page.waitForFunction(() => !!document.pointerLockElement)
  const m = [...server.rooms.values()][0].match
  const s = m.state,
    w = s.players.find((p) => p.warden),
    p = s.players.find((q) => !q.warden)
  async function until(check) {
    for (let i = 0; i < 250; i++) {
      if (check()) return
      await wait(40)
    }
    console.log({
      mode: m.brain?.mode,
      angle: s.doors[0],
      guard: [w.x, w.z],
      student: [p.x, p.z],
      prompt: await page.locator('body').innerText(),
    })
    throw Error('Timed out waiting for ' + check)
  }
  m.start = Date.now() - 35000
  await until(() => w.action === 'Peek_through_door' && s.doors[0] > 0.125)
  const door = hinge(0, s.doors[0])
  await page.evaluate(
    ({ movementX, movementY }) => window.dispatchEvent(new MouseEvent('mousemove', { movementX, movementY })),
    {
      movementX: (p.yaw - Math.atan2(p.x - door.x, p.z - door.z)) / 0.0021,
      movementY: (p.pitch - Math.atan2(door.y - p.y - 1.62, Math.hypot(p.x - door.x, p.z - door.z))) / 0.0021,
    },
  )
  await wait(450)
  await shot('mid-peek')
  assert.equal(w.action, 'Peek_through_door')
  await page.keyboard.press('e')
  await until(() => s.doors[0] === 1 && Math.abs(w.x) > 1.15)
  assert.notEqual(w.action, 'Peek_through_door')
  await wait(300)
  await shot('peek-open')
  console.log('Student opened 207 during peek and the Warden stepped aside.')
  if (uhd) await page.setViewportSize({ width: 3840, height: 2160 })
  m.physics.take(s.items[0], p)
  m.start = Date.now() - RULES.inspection
  await until(() => p.caught)
  const film = page.locator('.capture-film video')
  await film.waitFor({ timeout: 3000 })
  await page.waitForFunction(() => document.querySelector('.capture-film video')?.currentTime > 0.56)
  assert.equal(server.rooms.size, 0)
  assert.equal(await page.locator('.hud,.game-over').count(), 0)
  assert(await film.evaluate((v) => !v.paused && Math.abs(v.duration - 1.6) < 0.12))
  const dimensions = await film.evaluate((v) => [v.videoWidth, v.videoHeight])
  assert.deepEqual(dimensions, uhd ? [3840, 2160] : [1920, 1080])
  await shot(uhd ? 'caught-4k' : 'caught')
  await page.waitForSelector('.game-over', { timeout: 5000 })
  const start = Date.now()
  const text = await page.locator('body').innerText()
  assert.equal(await page.locator('.game-over h1').innerText(), 'CAUGHT IN 4K')
  assert.doesNotMatch(text, /game over/i)
  assert.match(text, /Hosteler/i)
  assert.doesNotMatch(text, /original beat|honest visions|play now|\d+:\d+/i)
  await wait(600)
  assert(
    await page
      .locator('.game-over h1')
      .evaluate(
        (el) =>
          el.getBoundingClientRect().left >= 0 &&
          el.getBoundingClientRect().right <= innerWidth &&
          el.scrollWidth <= el.clientWidth,
      ),
  )
  if (uhd) await page.screenshot({ path: '/tmp/warden-caught-title-4k.png' })
  else await shot('caught-over')
  await page.waitForSelector('video[src="/videos/outro.mp4"]', { timeout: 4500 })
  assert(Math.abs(Date.now() - start - RULES.results) < 600)
  await page.keyboard.press('Escape')
  await page.waitForSelector('nav')
  assert.deepEqual(errors, [])
  console.log('Final catch survived room cleanup, then CAUGHT IN 4K, spoiler and menu passed.')
} finally {
  await browser?.close()
  server.close()
}

// Production browser check. Stage only the held item. Use actual input,
// Rapier impact, snapshot, contextual prompt and cleanup.
import assert from 'node:assert/strict'
import { setTimeout as wait } from 'node:timers/promises'
import { chromium } from 'playwright'
import { localGame } from './local-game.mjs'
import { items } from '../shared/scene.ts'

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
  page.on('console', (m) => {
    if (m.type() === 'error') console.error(m.text().slice(-350))
  })
  await page.goto(server.base + '?profile')
  await page.waitForSelector('video')
  await page.keyboard.press('Escape')
  for (const name of ['Practice', 'Start practice'])
    await page.getByRole('button', { name, exact: true }).first().click({ timeout: 50000 })
  await page.waitForSelector('.lockHint', { timeout: 50000 })
  await page.mouse.click(640, 360)
  await page.waitForFunction(() => !!document.pointerLockElement)
  const m = [...server.rooms.values()][0].match
  const s = m.state,
    p = s.players.find((q) => !q.warden)
  const bottle = s.items.find((i) => items[i.id].node === 'amber_bottle')
  m.physics.take(bottle, p)
  const events = []
  const sound = m.sound
  m.sound = (e, ...args) => {
    events.push(e.kind)
    sound(e, ...args)
  }
  await page.getByText('Alcohol bottle', { exact: true }).first().waitFor()
  await wait(500)
  await page.keyboard.press('q')
  for (let j = 0; j < 100 && !bottle.brokenAt; j++) await wait(50)
  assert(bottle.brokenAt)
  assert.equal(events.filter((e) => e === 'shatter').length, 1)
  const x = p.x - bottle.x,
    z = p.z - bottle.z
  await page.evaluate(
    ({ movementX, movementY }) => window.dispatchEvent(new MouseEvent('mousemove', { movementX, movementY })),
    {
      movementX: (p.yaw - Math.atan2(x, z)) / 0.0021,
      movementY: (p.pitch - Math.atan2(bottle.y - p.y - 1.62, Math.hypot(x, z))) / 0.0021,
    },
  )
  await page
    .getByText(/Clean up broken glass/i)
    .first()
    .waitFor({ timeout: 8000 })
  await wait(750)
  await page.screenshot({ path: '/tmp/warden-shards.jpg', quality: 93 })
  await page.keyboard.press('e')
  await page.waitForFunction(() => !document.body.innerText.toLowerCase().includes('clean up broken glass'))
  assert.equal(bottle.state, 'HIDDEN')
  assert.equal(m.hides.get(p.id), 1)
  console.log('Q, glass impact, E prompt and cleanup passed.')
  if (process.env.MEASURE) {
    await page.evaluate(
      ({ movementX, movementY }) =>
        window.dispatchEvent(new MouseEvent('mousemove', { movementX, movementY })),
      { movementX: p.yaw / 0.0021, movementY: p.pitch / 0.0021 },
    )
    await wait(350)
    await page.keyboard.press('f')
    await wait(1700)
    assert(p.flash)
    await page.evaluate(() => {
      const canvas = document.querySelector('.world canvas')
      window.series = []
      const tick = () => {
        window.series.push(JSON.parse(canvas.dataset.profile))
        requestAnimationFrame(tick)
      }
      requestAnimationFrame(tick)
    })
    for (const key of ['w', 's', 'w', 's']) {
      await page.keyboard.down(key)
      await wait(1390)
      await page.keyboard.up(key)
      await page.keyboard.press('v')
      await wait(410)
    }
    const frames = await page.evaluate(() => window.series)
    console.log(
      'Frames over 40 ms',
      frames
        .flatMap((f, i) => (f.frame > 40 ? [[i, Math.round(f.frame), Math.round(f.cpu), f.calls]] : []))
        .slice(0, 12),
    )
    const times = frames.map((v) => v.frame).sort((a, b) => a - b)
    console.log(
      'Practice, moving with flashlight, four view changes',
      frames.length,
      'frames',
      ((frames.length * 1000) / times.reduce((a, b) => a + b)).toFixed(1),
      'FPS',
      'p95',
      times[Math.floor(times.length * 0.95)].toFixed(2),
      'ms',
      'buffer widths',
      [...new Set(frames.map((f) => f.width))],
    )
  }
  assert.deepEqual(errors, [])
} finally {
  await browser?.close()
  server.close()
}

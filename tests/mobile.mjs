import assert from 'node:assert/strict'
import { chromium } from 'playwright'
import { mkdirSync } from 'node:fs'
const out = process.env.CAPTURES || '/tmp/warden-touch'
mkdirSync(out, { recursive: true })
const browser = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-swiftshader'] })
try {
  const page = await browser.newPage({
    viewport: { width: 844, height: 390 },
    isMobile: true,
    hasTouch: true,
    deviceScaleFactor: 2,
  })
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text().slice(-500))
  })
  const tap = (name) => page.getByRole('button', { name, exact: true }).first().tap({ timeout: 30000 })
  const sleep = (t) => page.waitForTimeout(t)
  const shot = async (name) => {
    await sleep(220)
    await page.screenshot({ path: out + '/' + name + '.jpg', quality: 92 })
  }
  const cd = await page.context().newCDPSession(page)
  const finger = (type, ...touchPoints) => cd.send('Input.dispatchTouchEvent', { type, touchPoints })
  const get = () =>
    page.evaluate(async () => {
      const { latest, useSession } = await import(
        performance.getEntriesByType('resource').find((r) => r.name.includes('/src/stores/session.ts')).name
      )
      return latest().players.find((p) => p.id === useSession.getState().id)
    })
  await page.goto((process.env.TEST_SERVER || 'http://127.0.0.1:5186') + '/?profile')
  await page.getByRole('button', { name: /Skip intro/i }).tap()
  await page.waitForSelector('nav')
  await sleep(750)
  await shot('menu')
  await tap('Practice')
  await shot('practice')
  await tap('Start practice')
  await page.waitForSelector('.stick')
  await page.waitForFunction(() => document.fullscreenElement === document.documentElement, undefined, {
    timeout: 3500,
  })
  await shot('landscape')
  const point = async (selector, id) => {
    const box = await page.locator(selector).boundingBox()
    return { x: box.x + box.width / 2, y: box.y + box.height / 2, id }
  }
  const stick = await page.locator('.stick').boundingBox()
  const center = { x: stick.x + stick.width / 2, y: stick.y + stick.height / 2, id: 1 }
  const aim = { x: 505, y: 166, id: 2 }
  const walk = { ...center, y: center.y - 44 }
  const before = await get()
  await finger('touchStart', center)
  await finger('touchStart', center, aim)
  const run = await point('.touchSprint', 3)
  await finger('touchStart', center, aim, run)
  assert.equal(await page.locator('.touchSprint').getAttribute('aria-pressed'), 'true')
  await finger('touchMove', walk, { ...aim, x: aim.x + 70 }, run)
  await sleep(320)
  const moving = await get()
  assert(moving.z < before.z - 0.42 && moving.stamina < 99 && Math.abs(moving.yaw - before.yaw) > 0.15)
  await shot('sprint')
  await finger('touchCancel')
  await sleep(450)
  const stopped = await get()
  assert(Math.hypot(stopped.vx, stopped.vz) < 0.1, 'cancel should stop walking')
  await tap('Crouch')
  await sleep(200)
  assert((await get()).crouch)
  assert.equal(await page.locator('.touchSprint').getAttribute('aria-pressed'), 'false')
  await tap('Crouch')
  await tap('Light')
  await tap('Third person')
  await tap('Swap shoulders')
  await shot('shoulder')
  assert((await get()).flash)
  await tap('First person')
  await tap('Objectives')
  await shot('objectives')
  await tap('Close')
  await tap('Menu')
  await shot('settings')
  await tap('Resume')
  await sleep(240)
  const face = async (x, y, z) => {
    const p = await get()
    const sensitivity = (0.0021 * 960) / 390
    const dx = (p.yaw - Math.atan2(p.x - x, p.z - z)) / sensitivity
    const dy = (p.pitch - Math.atan2(y - p.y - 1.62, Math.hypot(x - p.x, z - p.z))) / sensitivity
    const start = { id: 1, x: 420, y: 165 }
    await finger('touchStart', start)
    await finger('touchMove', { ...start, x: start.x + dx, y: start.y + dy })
    await finger('touchEnd')
    await sleep(350)
  }
  const item = await page.evaluate(async () => {
    const { latest } = await import(
      performance.getEntriesByType('resource').find((r) => r.name.includes('/src/stores/session.ts')).name
    )
    return latest().items.find((i) => Math.abs(i.x + 0.44) < 0.15 && i.z < -5.9)
  })
  assert(item)
  await face(0, 1.62, -6)
  const pos = await get()
  await finger('touchStart', center)
  await finger('touchMove', walk)
  await sleep((Math.max(0, Math.hypot(pos.x, pos.z + 6) - 1.67) * 1000) / 2.25)
  await finger('touchEnd')
  await sleep(340)
  await face(item.x, item.y, item.z)
  await shot('pickup')
  await tap('Use')
  await page.waitForSelector('.touchInspect', { timeout: 3000 })
  await sleep(500)
  await finger('touchStart', await point('.touchInspect', 1))
  await sleep(320)
  assert.equal(await page.locator('.touchInspect').getAttribute('aria-pressed'), 'true')
  await shot('inspect')
  await finger('touchEnd')
  for (const [width, height] of [
    [667, 375],
    [568, 320],
    [390, 844],
    [320, 568],
    [768, 1024],
  ]) {
    await page.setViewportSize({ width, height })
    await shot('touch-' + width)
    const problems = await page.evaluate(() => {
      const controls = Array.from(document.querySelectorAll('.touch button,.stick'))
      const bad = []
      controls.forEach((el, i) => {
        const r = el.getBoundingClientRect()
        if (r.width < 43.9 || r.height < 43.9 || r.left < 0 || r.right > innerWidth || r.bottom > innerHeight)
          bad.push(el.outerHTML.slice(0, 75))
        for (const b of controls.slice(i + 1)) {
          const s = b.getBoundingClientRect()
          if (
            Math.min(r.right, s.right) - Math.max(r.left, s.left) > 1 &&
            Math.min(r.bottom, s.bottom) - Math.max(r.top, s.top) > 1
          )
            bad.push([el.className, b.className])
        }
      })
      return bad
    })
    assert.deepEqual(problems, [], width + 'px ' + JSON.stringify(problems))
  }
  await tap('Drop')
  await page.waitForSelector('.touchInspect', { state: 'detached', timeout: 3000 })
  assert.deepEqual(errors, [])
  console.log(
    'Multi-touch look and movement, stamina, cancel, crouch, light, camera, checklist, settings, pickup, inspect, rotation and drop passed.',
  )
} finally {
  await browser.close()
}

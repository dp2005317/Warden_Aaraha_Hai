// Stage the first seven finds and poses in an isolated room. The final pickup,
// key theft and sprint use browser controls through the normal game server.
import assert from 'node:assert/strict'
import { setTimeout as wait } from 'node:timers/promises'
import { chromium } from 'playwright'
import { localGame } from './local-game.mjs'
import { mkdirSync } from 'node:fs'
const mobile = !!process.env.MOBILE
const dir = process.env.CAPTURES || '/tmp/warden-escape'
mkdirSync(dir, { recursive: true })
const server = await localGame()
let browser
try {
  browser = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-swiftshader'] })
  const page = await browser.newPage(
    mobile
      ? { viewport: { width: 844, height: 390 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 }
      : { viewport: { width: 1280, height: 720 } },
  )
  const cd = await page.context().newCDPSession(page)
  const touch = (type, ...touchPoints) => cd.send('Input.dispatchTouchEvent', { type, touchPoints })
  const interact = () => (mobile ? page.locator('.touchUse').tap() : page.keyboard.press('e'))
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text().slice(-500))
  })
  const click = (name) => page.getByRole('button', { name, exact: true }).first().click({ timeout: 40000 })
  const shot = (name) => page.screenshot({ path: dir + '/' + name + '.jpg', quality: 92 })
  await page.goto(server.base)
  await page.waitForSelector('video')
  await page.keyboard.press('Escape')
  await click('Practice')
  await click('Very Hard')
  const levels = await page.locator('.roundLength span').allTextContents()
  assert.deepEqual(levels, ['5:00', '3:00', '1:30', '1:00'])
  await wait(800)
  await shot('difficulty')
  await click('Start practice')
  if (mobile) await page.waitForSelector('.stick')
  else {
    await page.waitForSelector('.lockHint')
    await page.mouse.click(640, 360)
    await page.waitForFunction(() => Boolean(document.pointerLockElement))
  }
  const m = [...server.rooms.values()][0].match
  const s = m.state,
    p = s.players.find((q) => !q.warden),
    w = s.players.find((q) => q.warden)
  const until = async (fn) => {
    for (let i = 0; i < 150; i++) {
      if (fn()) return
      await wait(30)
    }
    console.log(
      await page.locator('body').innerText(),
      [p.x, p.z, p.yaw, p.pitch],
      [w.x, w.z, w.action],
      errors,
    )
    throw Error('Condition failed ' + fn)
  }
  assert.equal(s.duration, 60000)
  const stage = (q, x, z) => {
    Object.assign(q, { x, z, y: 0.009, vx: 0, vz: 0 })
    m.physics.characters.get(q.id).setTranslation({ x, y: 0.899, z })
  }
  const aim = async (yaw, pitch) => {
    if (mobile) {
      const factor = (0.0021 * 960) / 390
      await touch('touchStart', { x: 285, y: 155, id: 1 })
      await touch('touchMove', {
        x: 285 + (p.yaw - yaw) / factor,
        y: 155 + (p.pitch - pitch) / factor,
        id: 1,
      })
      await touch('touchEnd')
    } else
      await page.evaluate(
        ({ movementX, movementY }) =>
          window.dispatchEvent(new MouseEvent('mousemove', { movementX, movementY })),
        { movementX: (p.yaw - yaw) / 0.0021, movementY: (p.pitch - pitch) / 0.0021 },
      )
    await wait(270)
  }
  for (const i of s.items.slice(1)) i.foundAt = s.time - 3000
  s.duration += 70000
  stage(p, 3.95, 1.575)
  stage(w, 6.4, 1.575)
  const item = s.items[0]
  m.physics.bodies[0].setTranslation({ x: 4.94, y: 0.18, z: p.z }, true)
  await wait(320)
  await aim(-Math.PI / 2, Math.atan2(item.y - p.y - 1.62, item.x - p.x))
  const original = s.ends
  await interact()
  await until(() => s.items[0].owner === p.id)
  assert.equal(s.ends, original + 10000)
  await page.waitForSelector('.clockBonus', { timeout: 1600 })
  await shot('bonus')
  await aim(-Math.PI / 2, -0.17)
  await until(() => Math.hypot(w.x - p.x, w.z - p.z) < 1.54)
  await page
    .getByText(/Push Warden · Take key/)
    .first()
    .waitFor({ timeout: 2000 })
  await shot('take-key')
  await interact()
  await until(() => s.keyOwner === p.id)
  assert.equal(w.action, 'Stagger')
  await wait(105)
  await shot('shove')
  if (mobile) {
    await page.locator('.touchSprint').tap()
    const b = await page.locator('.stick').boundingBox()
    const point = { x: b.x + b.width / 2, y: b.y + b.height / 2, id: 1 }
    await touch('touchStart', point)
    await touch('touchMove', { ...point, y: point.y - 46 })
  } else {
    await page.keyboard.down('ShiftLeft')
    await page.keyboard.down('w')
  }
  await until(() => s.unlocked)
  await wait(265)
  await shot('run')
  await until(() => p.escaped)
  if (mobile) await touch('touchEnd')
  else {
    await page.keyboard.up('w')
    await page.keyboard.up('ShiftLeft')
  }
  const film = page.locator('.escape-film video')
  await film.waitFor({ timeout: 4000 })
  await page.waitForFunction(() => document.querySelector('.escape-film video')?.currentTime > 1.25)
  assert.deepEqual(
    await film.evaluate((v) => [v.videoWidth, v.videoHeight, Math.round(v.duration * 10)]),
    mobile ? [1280, 720, 52] : [1920, 1080, 52],
  )
  assert.equal(server.rooms.size, 0)
  await shot('film')
  await page.waitForSelector('.game-over', { timeout: 7000 })
  await wait(540)
  assert.equal(await page.locator('.game-over h1').innerText(), 'HOSTELER WINS')
  await shot('win')
  await page.waitForSelector('video[src="/videos/outro.mp4"]', { timeout: 4500 })
  await page.waitForFunction(() => document.querySelector('video').currentTime > 0)
  assert(!p.caught)
  assert.deepEqual(errors, [])
  console.log(
    'Difficulty labels, Very Hard clock, bonus, push, stun, gate sprint escape, film, winner and outro passed.',
  )
} finally {
  await browser?.close()
  server.close()
}

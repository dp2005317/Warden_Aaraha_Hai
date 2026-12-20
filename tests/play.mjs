import { chromium } from 'playwright'
import assert from 'node:assert/strict'
const browser = await chromium.launch({
  channel: 'chrome',
  headless: true,
  args: ['--enable-unsafe-swiftshader'],
})
try {
  const page = await browser.newPage({ viewport: { width: 1248, height: 702 } })
  // Trace the actual decoded clips through Web Audio. A successful HTTP
  // response alone would miss decoding failures or silent fallback pulses.
  await page.addInitScript(() => {
    window.tones = 0
    const osc = BaseAudioContext.prototype.createOscillator
    BaseAudioContext.prototype.createOscillator = function () {
      window.tones++
      return osc.call(this)
    }
    const labels = new WeakMap()
    const read = Response.prototype.arrayBuffer
    Response.prototype.arrayBuffer = async function () {
      const bytes = await read.call(this)
      if (this.url.includes('/audio/')) labels.set(bytes, this.url.split('/').pop().split('.')[0])
      return bytes
    }
    const decode = BaseAudioContext.prototype.decodeAudioData
    BaseAudioContext.prototype.decodeAudioData = async function (bytes, ...callbacks) {
      const buffer = await decode.call(this, bytes, ...callbacks)
      if (labels.has(bytes)) labels.set(buffer, labels.get(bytes))
      return buffer
    }
    const start = AudioBufferSourceNode.prototype.start
    window.heard = []
    AudioBufferSourceNode.prototype.start = function (...params) {
      const clip = labels.get(this.buffer)
      if (clip && this.context.state === 'running') window.heard.push([clip, params[1] ?? 0])
      return start.apply(this, params)
    }
  })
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
  await page.locator('video').evaluate((v) => (v.currentTime = 59.5))
  await page.waitForSelector('nav')
  await sleep(1200)
  const button = (n) => page.getByRole('button', { name: n, exact: true }).first()
  await button('Practice').hover()
  await sleep(1300)
  await shot('highlight')
  assert.deepEqual(await page.evaluate(() => window.heard), [], 'silent menu navigation')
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
  await aim(0, 1.62, -6)
  await page.keyboard.down('w')
  await sleep(1470)
  await page.keyboard.up('w')
  await sleep(350)
  const { p, items } = await data()
  console.log('moved', p.x, p.z)
  const item = items.find((i) => Math.abs(i.x + 0.44) < 0.15 && i.z < -5.9)
  assert(item)
  await aim(item.x, item.y, item.z)
  await shot('pickup')
  await page.keyboard.press('e')
  await sleep(850)
  await shot('hold')
  const held = (await data()).items.find((i) => i.owner === p.id)
  assert(held)
  await page.mouse.down({ button: 'right' })
  await sleep(600)
  await shot('inspect')
  await page.mouse.up({ button: 'right' })
  await aim(-3.39, 0.34, -2.8)
  await page.keyboard.down('w')
  await sleep(770)
  await page.keyboard.up('w')
  await page.keyboard.down('KeyC')
  await sleep(520)
  await aim(-3.39, 0.35, -2.8)
  await shot('under')
  await page.keyboard.press('e')
  await sleep(610)
  await shot('hidden')
  assert.equal((await data()).items[item.id].state, 'HIDDEN')
  await page.keyboard.up('KeyC')
  await aim(-0.15, 1.3, 0.1)
  await sleep(760)
  await shot('door')
  await page.keyboard.press('f')
  await sleep(600)
  await shot('flash')
  const cameraState = () =>
    page.evaluate(async () => {
      const { hud } = await import(
        performance.getEntriesByType('resource').find((r) => r.name.includes('/src/game/controller.ts')).name
      )
      const { third, side } = hud.getState()
      return [third, side]
    })
  await page.keyboard.press('v')
  await sleep(520)
  assert.deepEqual(await cameraState(), [true, 1])
  await shot('practice-right')
  await page.keyboard.press('b')
  await sleep(520)
  assert.deepEqual(await cameraState(), [true, -1])
  await shot('practice-left')
  await page.keyboard.press('v')
  assert.equal((await cameraState())[0], false)
  await page.keyboard.down('ShiftLeft')
  await page.keyboard.down('KeyS')
  await sleep(210)
  const leftSprint = (await data()).p
  assert(!leftSprint.crouch && leftSprint.stamina < 100, 'Left Shift should sprint')
  await page.keyboard.up('ShiftLeft')
  await page.keyboard.down('ShiftRight')
  await sleep(420)
  const sprint = (await data()).p
  await page.keyboard.up('KeyS')
  await page.keyboard.up('ShiftRight')
  assert.equal(sprint.crouch, false)
  assert.ok(sprint.stamina < leftSprint.stamina, 'Right Shift should sprint and consume stamina')
  const heard = await page.evaluate(() => window.heard)
  for (const loop of ['rain', 'corridor', 'pursuit'])
    assert.equal(heard.filter(([clip]) => clip === loop).length, 1)
  assert(
    heard.some(([clip]) => clip === 'handling'),
    'real pickup and hide should use recorded fabric',
  )
  assert(!heard.some(([clip]) => clip === 'keys'), 'boot steps should not trigger a key jingle')
  const steps = heard.filter(([clip]) => clip === 'shoes')
  assert.ok(steps.length >= 3)
  for (let i = 1; i < steps.length; i++) assert.notEqual(steps[i][1], steps[i - 1][1])
  // Trigger the less frequent events directly without waiting for inspection.
  const played = await page.evaluate(async (source) => {
    const { sound } = await import(
      performance.getEntriesByType('resource').find((r) => r.name.includes('/src/game/audio.ts')).name
    )
    for (const kind of [
      'push',
      'pickup',
      'hide',
      'card',
      'plastic',
      'foil',
      'inspection',
      'boot',
      'keys',
      'door',
      'caught',
      'alert',
      'metal',
      'can',
      'switch',
      'close',
      'locker',
      'shatter',
    ])
      sound({ source, kind, strength: 20 })
    return [...new Set(window.heard.map(([clip]) => clip))]
  }, sprint)
  for (const clip of [
    'handling',
    'carton',
    'plastic',
    'wrapper',
    'boots',
    'keys',
    'creak',
    'breath',
    'impact',
    'knock',
    'kettle',
    'can',
    'switch',
    'latch',
    'locker',
    'shatter',
  ])
    assert.ok(played.includes(clip), clip)
  console.log('Audio', played.join(', '), steps.length, 'student footsteps')
  assert.equal(await page.evaluate(() => window.tones), 0, 'no electronic menu or fallback beeps')
  assert.equal(errors.length, 0)
} finally {
  await browser.close()
}

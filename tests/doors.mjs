// One real browser and four idle peers. Stage the role, inspection and start
// positions in a private local room. All movement and door use go through input.
import { chromium } from 'playwright'
import { io } from 'socket.io-client'
import { once } from 'node:events'
import { mkdirSync } from 'node:fs'
import assert from 'node:assert/strict'
import { localGame } from './local-game.mjs'
import { wing } from '../shared/scene.ts'

const server = await localGame(),
  peers = []
const folder = process.env.CAPTURES || '/tmp/warden-doors'
mkdirSync(folder, { recursive: true })
let browser
try {
  browser = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-swiftshader'] })
  const page = await browser.newPage({ viewport: { width: 960, height: 540 } })
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  const wait = (t) => page.waitForTimeout(t)
  const click = (name) => page.getByRole('button', { name, exact: true }).first().click({ timeout: 60000 })
  await page.goto(server.base)
  await page.waitForSelector('video')
  await page.keyboard.press('Escape')
  await click('Settings')
  await click('Low')
  await click('Done')
  await click('Create room')
  await page.getByPlaceholder('Enter your name').fill('Tester')
  await page.getByLabel('Allow shoulder camera (V)').check()
  await click('Easy')
  await click('Create room')
  await click('Ready up')
  const [room] = server.rooms.values()
  for (let i = 0; i < 4; i++) {
    const sock = io(server.base)
    peers.push(sock)
    sock.emit('enter', { mode: 'join', code: room.code, name: 'Peer' + i })
    await once(sock, 'member')
    sock.emit('ready')
  }
  await click('Start match')
  while (!room.match) await wait(30)
  const m = room.match,
    s = m.state
  const local = room.players[0]
  const p = s.players.find((q) => q.id === local.id)
  const stage = (q, x, z) => {
    Object.assign(q, { x, z, y: 0.009, vx: 0, vz: 0 })
    m.physics.characters.get(q.id).setTranslation({ x, y: 0.899, z })
  }
  const guard = s.players.find((q) => q.warden)
  if (p !== guard) {
    m.roles.set(guard.id, m.roles.get(p.id))
    m.roles.set(p.id, 'Warden')
    guard.warden = false
    p.warden = true
  }
  s.entry = true
  for (const [idx, q] of s.players.filter((q) => q !== p).entries()) stage(q, -1.5 + idx, -4)
  stage(p, 0, 1.52)
  local.socket.emit('role', { role: 'Warden', state: s, thirdPerson: true })
  await page.waitForSelector('.lockHint', { timeout: 40000 })
  await page.mouse.click(480, 270)
  await page.waitForFunction(() => !!document.pointerLockElement)
  await wait(450)
  assert.match(await page.locator('.role').innerText(), /warden/i)
  const aim = async (yaw) => {
    await page.evaluate(
      ([movementX, movementY]) => window.dispatchEvent(new MouseEvent('mousemove', { movementX, movementY })),
      [(p.yaw - yaw) / 0.0021, (p.pitch + 0.18) / 0.0021],
    )
    await wait(420)
  }
  const hold = async (key, ms) => {
    await page.keyboard.down(key)
    await wait(ms)
    await page.keyboard.up(key)
    await wait(340)
  }
  const shot = async (name) => {
    console.log(
      name,
      p.x.toFixed(2),
      p.z.toFixed(2),
      (await page.locator('.prompt').innerText()).slice(0, 50),
    )
    await page.screenshot({ path: folder + '/' + name + '.jpg', quality: 88 })
  }
  for (const camera of ['FPP', 'TPP']) {
    if (camera === 'TPP') await page.keyboard.press('v')
    // Also start right against a closed leaf and hold forward as it swings.
    const index = camera === 'FPP' ? 8 : 5
    const x = wing[index - 5].x
    // Finish closing from outside the arc before setting up the next run.
    m.goals[index] = 0
    await wait(850)
    assert.equal(s.doors[index], 0)
    stage(p, x, 3.62)
    await wait(500)
    await aim(0)
    await page.keyboard.press('e')
    await hold('w', 810)
    await shot(camera + '-push-through')
    assert(s.doors[index] < -0.95 && p.z < 2.5, 'open and walk in ' + camera)
    m.goals[index] = 0
    for (const i of camera === 'FPP' ? [0, 5, 6] : [0, 7, 8]) {
      const x = i ? wing[i - 5].x : 0
      stage(p, x, 1.52)
      await wait(420)
      await aim(i ? Math.PI : 0)
      if (s.doors[i] < 0.9) await page.keyboard.press('e')
      await wait(900)
      await shot(camera + '-outside-' + i)
      assert(s.doors[i] > 0.95, 'door ' + i)
      await hold('w', 1470)
      await shot(camera + '-inside-' + i)
      assert(i ? p.z > 3.7 : p.z < -0.9, 'enter ' + i)
      if (camera === 'TPP') await page.keyboard.press('b')
      await hold('s', 1320)
      await shot(camera + '-return-' + i)
      assert(p.z > 0.23 && p.z < 2.65, 'back through ' + i)
    }
  }
  assert.deepEqual(errors, [])
  console.log('Warden entered and backed out in both camera modes')
} finally {
  for (const s of peers) s.disconnect()
  await browser?.close()
  server.close()
}

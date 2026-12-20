import { chromium } from 'playwright'
import assert from 'node:assert/strict'
const server = process.env.CATCH ? await (await import('./local-game.mjs')).localGame() : null
const base = server?.base || process.env.TEST_SERVER || 'http://localhost:5173/'
const browser = await chromium.launch({
  channel: 'chrome',
  headless: true,
  args: [
    '--enable-unsafe-swiftshader',
    '--disable-background-timer-throttling',
    '--disable-renderer-backgrounding',
    '--disable-backgrounding-occluded-windows',
  ],
})
const errors = []
const count = process.env.PLAYERS === '6' ? 6 : 5
try {
  const clients = await Promise.all(
    Array.from({ length: count }, (_, i) => i).map(async (i) => {
      const p = await browser.newPage({ viewport: { width: 848, height: 480 } })
      p.on('pageerror', (e) => {
        console.log(e.message)
        errors.push(e)
      })
      p.on('console', (m) => {
        if (m.type() === 'error') {
          console.log(m.text().slice(0, 300))
          errors.push(m.text())
        }
      })
      await p.addInitScript(() =>
        localStorage.setItem(
          'room207.settings',
          JSON.stringify({ resolution: 85, textures: 1, shadows: 512, ao: false, aa: false, bloom: true }),
        ),
      )
      return p
    }),
  )
  const btn = (p, n) => p.getByRole('button', { name: n, exact: true }).first()
  async function join(p, i, code = '') {
    await p.goto(base + (i === 2 ? '?room=' + code : ''))
    await p.waitForSelector('video')
    await p.keyboard.press('Escape')
    if (i !== 2) {
      await btn(p, 'Settings').click()
      await btn(p, 'Low').click()
      await btn(p, 'Done').click()
    }
    if (i !== 2) await btn(p, i ? 'Join room' : 'Create room').click()
    await p
      .getByPlaceholder('Enter your name')
      .fill(['Arjun', 'Rohan', 'Ananya', 'Rishi', 'Kiran', 'Amit'][i])
    if (!i && count === 6) {
      await p.getByLabel('Six players').check()
      await p.getByLabel('Allow shoulder camera (V)').check()
    }
    if (i && i !== 2) await p.getByPlaceholder('5-character code').fill(code)
    if (i === 2) assert.equal(await p.getByPlaceholder('5-character code').inputValue(), code)
    await btn(p, i ? 'Join room' : 'Create room').click()
    await btn(p, 'Ready up').click({ timeout: 55000 })
    return p.locator('.code').innerText()
  }
  const code = await join(clients[0], 0)
  await Promise.all(clients.slice(1).map((p, i) => join(p, i + 1, code)))
  const shot = async (p, n) => p.screenshot({ path: '/private/tmp/warden-' + n + '.jpg', quality: 89 })
  await shot(clients[0], 'lobby')
  await btn(clients[0], 'Start match').click()
  const roles = await Promise.all(
    clients.map(async (p) => {
      await p.waitForSelector('.lockHint', { timeout: 45000 })
      const role = (await p.locator('.role').innerText()).split('\n')[0].toUpperCase()
      console.log('Playing', role)
      await shot(p, role + '-' + clients.indexOf(p))
      return role
    }),
  )
  console.log(roles)
  assert.deepEqual(roles.slice().sort(), [...Array(count - 2).fill('HOSTELER'), 'SABOTEUR', 'WARDEN'])
  if (server) {
    // Stage a valid catch in the corridor. The production server still checks
    // the item, reach and aim, and publishes ordinary snapshots and results.
    const match = server.rooms.get(code).match
    const state = match.state
    const w = state.players.find((p) => p.warden)
    const student = state.players.find((p) => match.roles.get(p.id) === 'Hosteler')
    const victim = clients[['Arjun', 'Rohan', 'Ananya', 'Rishi', 'Kiran', 'Amit'].indexOf(student.name)]
    state.entry = true
    for (const p of [w, student]) {
      const x = p === w ? 0 : 1.1,
        z = 1.5
      Object.assign(p, { x, z })
      match.physics.characters.get(p.id).setTranslation({ x, y: 0.9, z })
    }
    Object.assign(match.inputs.get(w.id), { yaw: -Math.PI / 2, pitch: -0.2 })
    const saboteur = state.players.find((p) => match.roles.get(p.id) === 'Saboteur')
    Object.assign(saboteur, { x: 2.3, z: 1.5, yaw: Math.PI / 2, pitch: -0.2 })
    Object.assign(match.inputs.get(saboteur.id), { yaw: Math.PI / 2, pitch: -0.2 })
    match.act(saboteur.id, 'use')
    assert(match.reported.has(student.id))
    match.act(w.id, 'use')
    assert(student.caught)
    await victim.waitForSelector('.capture-film video', { timeout: 5000 })
    for (const page of clients)
      if (page !== victim) {
        assert(await page.locator('.timer').isVisible())
        assert.equal(await page.locator('video').count(), 0)
      }
    await victim.keyboard.press('Space')
    await victim.getByText('Caught in 4K · Waiting for the others').waitFor({ timeout: 4000 })
    assert.equal(server.rooms.size, 1)
    match.start = Date.now() - 90000
    await Promise.all(clients.map((page) => page.waitForSelector('.game-over', { timeout: 4500 })))
    assert.equal(await victim.locator('video').count(), 0)
    for (const page of clients)
      assert.equal(
        await page.locator('.game-over h1').innerText(),
        page === victim
          ? 'CAUGHT IN 4K'
          : roles[clients.indexOf(page)] === 'SABOTEUR'
            ? 'SABOTEUR WINS'
            : 'WARDEN WINS',
      )
    const sabPage = clients[roles.indexOf('SABOTEUR')]
    assert.match(await sabPage.locator('.verdictDetail').innerText(), /caught the Hosteler you reported/i)
    await sabPage.waitForTimeout(480)
    await Promise.all([
      shot(sabPage, 'assist-win'),
      shot(clients[roles.indexOf('WARDEN')], 'warden-win'),
      shot(victim, 'caught-with-assist'),
    ])
    await Promise.all(
      clients.map((page) => page.waitForSelector('video[src="/videos/outro.mp4"]', { timeout: 5500 })),
    )
    assert.equal(server.rooms.size, 0)
    console.log('Only the caught player saw the film. Skip, waiting and private results passed.')
  } else if (process.env.FULL) {
    await Promise.all(
      clients.map(async (p) => {
        await p.waitForSelector('.game-over', { timeout: 105000 })
        const result = await p.locator('body').innerText()
        assert(!/Arjun|Rohan|Ananya|Kiran|Rishi/i.test(result))
        assert(!result.includes(code))
        assert(!/original beat|play now|honest visions/i.test(result))
      }),
    )
    await shot(clients[0], 'results')
    // Skipping the film on one client must not interrupt the other players.
    const film = 'video[src="/videos/outro.mp4"]'
    await clients[0].waitForSelector(film)
    await clients[0].keyboard.press('Escape')
    await clients[0].waitForSelector('nav')
    await Promise.all(
      clients.slice(1).map(async (p) => {
        await p.waitForSelector(film, { timeout: 15000 })
        await p.waitForFunction(() => document.querySelector('video')?.currentTime > 0)
        await p.waitForSelector('nav', { timeout: 25000 })
      }),
    )
    for (const p of clients) {
      const prefs = await p.evaluate(() => {
        if (sessionStorage.length || location.search || localStorage.length !== 1) return null
        return localStorage.getItem('room207.settings')
      })
      assert(
        prefs &&
          !prefs.includes(code) &&
          !/Arjun|Rohan|Ananya|Kiran|Rishi|Amit|secret|token|roomCode/i.test(prefs),
      )
      assert.equal(JSON.parse(prefs).textures, p === clients[2] ? 1 : 2)
      assert(!(await p.locator('body').innerText()).includes(code))
    }
    console.log('Browser match ended and returned to menu')
  }
  assert.equal(errors.length, 0)
} finally {
  await browser.close()
  server?.close()
}

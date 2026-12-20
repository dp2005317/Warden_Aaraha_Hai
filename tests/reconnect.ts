import { Server } from 'socket.io'
import { io as connect, type Socket } from 'socket.io-client'
import { createServer } from 'node:http'
import { once } from 'node:events'
import assert from 'node:assert/strict'
import { register } from '../server/src/rooms'
import { target, wing, rocker } from '../shared/scene'
import { idle, type Lobby, type State } from '../shared/game'
import { setTimeout as wait } from 'node:timers/promises'
const http = createServer(),
  io = new Server(http),
  manager = await register(io)
http.listen(0, '127.0.0.1')
await once(http, 'listening')
const address = http.address()
if (!address || typeof address === 'string') throw Error('No port')
const url = 'http://127.0.0.1:' + address.port
const clients: Socket[] = []
function open() {
  const c = connect(url, { transports: ['websocket'], forceNew: true, reconnection: false })
  clients.push(c)
  return c
}
async function event(c: Socket, name: string) {
  const [data] = await once(c as any, name, { signal: AbortSignal.timeout(4000) })
  return data
}
async function enter(c: Socket, data: object) {
  const joined = event(c, 'member')
  c.emit('enter', data)
  return joined
}
async function until(test: () => boolean) {
  for (let i = 0; i < 100; i++) {
    if (test()) return
    await wait(20)
  }
  throw Error('State did not converge')
}
try {
  const [a, b, c, d] = [open(), open(), open(), open()]
  let lobby: Lobby | undefined
  b.on('lobby', (s) => (lobby = s))
  const { code } = await enter(a, { mode: 'create', name: 'One', difficulty: 'Easy' })
  const two = await enter(b, { mode: 'join', code, name: 'Two' })
  const three = await enter(c, { mode: 'join', code, name: 'Three' })
  await enter(d, { mode: 'join', code, name: 'Four' })
  a.emit('leave')
  await until(() => lobby?.host === two.id && lobby?.players.length === 3)
  const room = manager.rooms.get(code)!
  const issue = event(b, 'issue')
  b.emit('start')
  assert.match(await issue, /five/)
  const e = open(),
    f = open()
  await enter(e, { mode: 'join', code, name: 'Five' })
  await enter(f, { mode: 'join', code, name: 'Six' })
  const full = event(a, 'issue')
  a.emit('enter', { mode: 'join', code, name: 'Seven' })
  assert.match(await full, /full/i)
  const roles = Promise.all([b, c, d, e, f].map((x) => event(x, 'role')))
  for (const client of [b, c, d, e, f]) client.emit('ready')
  await until(() => lobby!.players.every((p) => p.ready))
  b.emit('start')
  const assigned = await roles
  c.disconnect()
  await until(() => !room.players.find((p) => p.id === three.id)?.socket)
  const replacement = open()
  const restored = event(replacement, 'role')
  await enter(replacement, { code, secret: three.secret })
  assert.equal((await restored).role, assigned[1].role)
  const m = room.match!
  assert.equal(m.state.duration, 300000)
  m.start = Date.now() - 46000
  await until(() => m.state.entry)
  const w = m.state.players.find((p) => p.warden)!
  Object.assign(w, { x: 0, y: 0.009, z: 0.9, yaw: 0, pitch: 0 })
  m.physics.characters.get(w.id)!.setTranslation({ x: 0, y: 0.9, z: 0.9 })
  const sockets = [b, replacement, d, e, f],
    index = m.state.players.indexOf(w)
  const views: State[] = []
  sockets.forEach((socket, i) => socket.on('snapshot', (s) => (views[i] = s)))
  sockets[index].emit('input', { ...idle, seq: 1 })
  await wait(175)
  sockets[index].emit('act', { command: 'use', seq: 1, expected: 'door:0' })
  await until(() => views.length === 5 && views.filter((s) => s?.doors[0] === 1).length === 5)
  assert(views.every((s) => s.players[index].flash))
  const student = m.state.players.findIndex((p) => m.roles.get(p.id) === 'Hosteler')
  const actor = m.state.players[student]
  assert(assigned.every((r) => r.thirdPerson === false))
  let seq = 0
  // Stage positions on the test server. A real client submits aim and action, then all peers must agree.
  async function useAt(
    x: number,
    z: number,
    point: { x: number; y: number; z: number },
    expected: string,
    crouch = false,
  ) {
    await wait(210)
    Object.assign(actor, { x, z, y: 0.009, vx: 0, vz: 0 })
    m.physics.characters.get(actor.id)!.setTranslation({ x, y: actor.crouch ? 0.599 : 0.899, z })
    const yaw = Math.atan2(x - point.x, z - point.z)
    const pitch = Math.atan2(point.y - (crouch ? 1.029 : 1.629), Math.hypot(point.x - x, point.z - z))
    const input = { ...idle, seq: ++seq, crouch, yaw, pitch }
    sockets[student].emit('input', input)
    await until(() => views.every((v) => v.players[student].ack === input.seq))
    const chosen = target(actor, m.state, 'Hosteler')
    assert.equal(
      chosen?.op + ':' + chosen?.id,
      expected,
      JSON.stringify({ expected, chosen, x, z, point, crouch: actor.crouch }),
    )
    sockets[student].emit('act', { seq, command: 'use', expected })
  }
  await useAt(-1.14, -1.05, rocker, 'switch:0')
  await until(() => views.every((v) => v.light))
  await wait(220)
  sockets[student].emit('act', { seq: ++seq, command: 'flash' })
  await until(() => views.every((v) => v.players[student].flash))
  await useAt(-3.32, -4.8, { x: -3.42, y: 1.22, z: -6.28 }, 'door:1')
  await until(() => views.every((v) => v.doors[1] > 0.94))
  for (const item of m.state.items) {
    let x =
      item.z > 3
        ? wing.find((r) => Math.abs(r.bed - item.x) < 0.1)!.x
        : Math.abs(item.x) > 1
          ? item.x - Math.sign(item.x) * 1.06
          : item.x
    if (item.z > 3) x += Math.sign(x - item.x) * 0.33
    const z = item.z < -5 ? -4.74 : item.z + 0.18
    await useAt(x, z, item, 'pick:' + item.id)
    await until(() =>
      views.every((v) => v.items[item.id].owner === actor.id && v.players[student].targetId === item.id),
    )
    await useAt(-2, -2.9, { x: -3.26, y: 0.3, z: -2.9 }, 'hide:0', true)
    await until(() => views.every((v) => v.items[item.id].state === 'HIDDEN' && v.players[student].crouch))
  }
  assert(views.every((v) => !v.keyOwner && v.duration === 380000 && v.ends === m.start + 380000))
  await useAt(-1.25, 0.9, { x: w.x, y: 1.38, z: w.z }, 'push:' + index)
  await until(() => views.every((v) => v.keyOwner === actor.id && v.players[index].action === 'Stagger'))
  console.log(
    'Five peers agreed on lighting, flashlight, locker, eight pickups, 80 bonus seconds, crouched hides and a single key theft.',
  )
  const roster = room.players.slice()
  const results = Promise.all(sockets.map((x) => event(x, 'results')))
  m.start = Date.now() - m.state.duration - 1
  const summaries = await results
  summaries.forEach((r, i) => {
    assert.equal(r.role, assigned[i].role)
    for (const key of ['id', 'players', 'name', 'code', 'secret']) assert(!(key in r))
  })
  assert(roster.every((p) => !p.name && !p.id && !p.secret && !p.socket))
  assert(!room.code && !room.host && !room.link && !room.match)
  assert(!m.results && !m.state.players.length && !m.state.items.length && !m.reported.size)
  const missing = event(a, 'issue')
  a.emit('enter', { mode: 'join', code, name: 'Late' })
  assert.match(await missing, /not found/i)
  await until(() => manager.rooms.size === 0)
  assert.equal(m.roles.size, 0)
  assert.equal(m.physics.bodies.length, 0)
  assert.equal(room.players.length, 0)
  console.log('Host transfer, reconnect, synchronized door, role continuity and cleanup passed.')
  for (let n = 0; n < 20; n++) {
    const x = await enter(b, { mode: 'practice', name: 'Test', difficulty: 'Normal' })
    const r = manager.rooms.get(x.code)!
    assert(r.match)
    b.emit('leave')
    await until(() => manager.rooms.size === 0)
    assert.equal(r.players.length, 0)
    assert(!r.match)
  }
  console.log('20 repeated matches released their rooms, rosters and physics worlds.')
} finally {
  clients.forEach((c) => c.close())
  manager.close()
  io.close()
}

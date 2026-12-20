import test, { afterEach } from 'node:test'
import assert from 'node:assert/strict'
import { Match } from '../server/src/match'
import { ready } from '../server/src/physics'
import {
  target,
  items,
  wing,
  predict,
  wardenClearance,
  exitPoint,
  solids,
  visible,
  hinge,
  horizontalDistance,
} from '../shared/scene'
import { RULES, difficulties, idle, eye, type Player, type Point, type Role } from '../shared/game'
await ready
let game: Match
const begin = (n = 5) => {
  game = new Match(
    Array.from({ length: n }, (_, i) => ({ id: '' + i, name: 'test' + i })),
    0,
    () => {},
  )
  game.tick(5000)
  return game
}
const role = (r: Role) => game.state.players.find((p) => game.roles.get(p.id) === r)!
function look(p: Player, x: number, z: number, at: Point, crouch = false) {
  Object.assign(p, { x, z, crouch })
  const o = eye(p)
  p.yaw = Math.atan2(x - at.x, z - at.z)
  p.pitch = Math.atan2(at.y - o.y, Math.hypot(at.x - x, at.z - z))
}
function ticks(n: number) {
  for (let i = 0; i < n; i++) game.tick(game.state.time + 1000 / 60)
}
afterEach(() => game?.dispose())
test('timing, private assignments and outcomes', () => {
  const m = begin(),
    s = m.state
  assert.equal([...m.roles.values()].filter((r) => r === 'Hosteler').length, 3)
  assert(!JSON.stringify(s).includes('Saboteur'))
  m.tick(49999)
  assert(!s.entry)
  m.tick(50000)
  assert(s.entry)
  m.tick(94999)
  assert.equal(s.phase, 'playing')
  assert.equal(m.tick(95000), 'results')
  assert.equal(s.ends, 95000 + RULES.results)
  assert.equal(m.tick(95000 + RULES.results - 1), undefined)
  assert.equal(m.tick(95000 + RULES.results), 'destroy')
  assert(!m.summary(role('Hosteler').id).won)
})
test('wall, cot, closed door, sprint and invalid inputs', () => {
  const m = begin(),
    p = role('Hosteler')
  let seq = 1
  for (const [x, z, yaw] of [
    [0, -2.7, Math.PI / 2],
    [0, -1, Math.PI],
    [0, -0.91, -Math.PI / 2],
  ]) {
    Object.assign(p, { x, z, yaw, vx: 0, vz: 0 })
    m.physics.characters.get(p.id)!.setTranslation({ x, y: 0.9, z })
    for (let n = 0; n < 12; n++) {
      m.input(p.id, { ...idle, forward: 1, yaw, seq: seq++, sprint: true })
      ticks(12)
    }
    if (yaw === Math.PI / 2) assert(Math.abs(p.x + 2.41) < 0.08)
    if (yaw === Math.PI) assert(p.z < -0.22 && p.z > -0.48)
    if (yaw < 0) assert(p.x < 3.97 && p.x > 3.8)
  }
  const valid = m.inputs.get(p.id)
  m.input(p.id, { ...idle, forward: Infinity, seq: seq++ })
  assert.equal(m.inputs.get(p.id), valid)
  m.input(p.id, { ...idle, right: 20, seq: seq++ })
  assert.equal(m.inputs.get(p.id)!.right, 1)
})
test('each physical spawn is reachable and only one player can claim an item', () => {
  const m = begin(),
    p = role('Hosteler'),
    a = m.state.players.find((q) => q !== p && m.roles.get(q.id) === 'Hosteler')!
  ticks(35)
  for (const item of m.state.items) {
    const x =
      item.z > 3
        ? wing.find((r) => Math.abs(r.bed - item.x) < 0.1)!.x
        : Math.abs(item.x) > 1
          ? item.x - Math.sign(item.x) * 1.06
          : item.x
    const z = item.z < -5 ? -4.74 : item.z + 0.18
    for (const player of [p, a]) {
      look(player, x, z, item)
      assert.equal(target(player, m.state, m.roles.get(player.id)!)?.id, item.id, items[item.id].label)
    }
    m.act(p.id, 'use')
    m.act(a.id, 'use')
    assert.equal(item.owner, p.id)
    assert.equal(item.state, 'HELD')
    item.owner = ''
    item.spot = 'West bed'
    item.state = 'HIDDEN'
    m.state.time += 300
  }
})
test('pickup, dynamic release, impact, settling and floor retention', () => {
  const m = begin(),
    p = role('Hosteler')
  const o = m.state.items[0]
  m.physics.take(o, p)
  Object.assign(p, { x: 0, z: -2, yaw: 0, pitch: 0 })
  m.act(p.id, 'drop')
  const y = o.y
  ticks(15)
  assert(o.y < y && o.y > 0.12)
  ticks(330)
  assert.equal(o.state, 'EXPOSED')
  assert(o.y > 0.068 && o.y < 0.15)
  assert(m.physics.bodies[0].isSleeping())
  assert(m.peak > 15)
})
test('bed requires crouch, Saboteur cannot retrieve, small items fit the bin', () => {
  const m = begin(),
    p = role('Hosteler'),
    sab = role('Saboteur')
  const item = m.state.items[4]
  m.physics.take(item, p)
  const bed = { x: -3.26, y: 0.3, z: -2.9 }
  look(p, -2, -2.9, bed)
  m.act(p.id, 'use')
  assert.equal(item.state, 'HELD')
  m.state.time += 200
  look(p, -2, -2.9, bed, true)
  m.act(p.id, 'use')
  assert.equal(item.state, 'HIDDEN')
  look(sab, -2, -2.9, bed, true)
  m.act(sab.id, 'use')
  assert.equal(item.state, 'HIDDEN')
  const small = m.state.items[3]
  m.physics.take(small, p)
  look(p, 1.58, -4.58, { x: 1.64, y: 0.4, z: -5.84 })
  m.state.time += 200
  m.act(p.id, 'use')
  assert.equal(small.spot, 'Dustbin')
})
test('locker doors move around actual hinges and permit hiding', () => {
  const m = begin(),
    p = role('Hosteler')
  look(p, -3.2, -5.1, hinge(1, 0))
  m.act(p.id, 'use')
  assert.equal(m.goals[1], 1)
  ticks(55)
  assert.equal(m.state.doors[1], 1)
  assert(horizontalDistance(hinge(1, 0), hinge(1, 1)) > 0.2)
  const item = m.state.items[1]
  m.physics.take(item, p)
  look(p, -3.2, -5.1, { x: -3.4, y: 1.05, z: -6.55 })
  m.act(p.id, 'use')
  assert.equal(item.spot, 'West almirah')
})
test('noise unlocks early, closed door blocks catches, confirmed catch preserves timer', () => {
  const m = begin(),
    p = role('Hosteler'),
    w = role('Warden')
  m.noise(p, 100, 'metal')
  assert(m.early && m.state.entry)
  m.physics.take(m.state.items[5], p)
  Object.assign(p, { x: 0, z: 0.66 })
  look(w, 0, -0.63, eye(p))
  assert(!visible(eye(w), eye(p), solids(m.state.doors)))
  m.act(w.id, 'use')
  assert(!p.caught)
  m.state.time += 280
  m.state.doors[0] = 1
  m.act(w.id, 'use')
  assert(p.caught)
  assert.equal(m.state.phase, 'playing')
  m.tick(95000)
  assert.equal(m.summary(w.id).won, true)
})
test('crouch generates less noise than normal steps', () => {
  const m = begin(),
    p = role('Hosteler')
  // Use the same unobstructed path regardless of which spawn draws this role.
  Object.assign(p, { x: 0, z: -0.85 })
  m.physics.characters.get(p.id)!.setTranslation({ x: 0, y: 0.9, z: -0.85 })
  for (let j = 1; j <= 5; j++) {
    m.input(p.id, { ...idle, forward: 1, crouch: true, seq: j })
    ticks(12)
  }
  const crouched = m.peak
  m.peak = 0
  for (let j = 6; j <= 10; j++) {
    m.input(p.id, { ...idle, forward: 1, seq: j })
    ticks(12)
  }
  assert(crouched < m.peak)
})

test('practice Warden peeks, unlocks and crosses the threshold on foot', () => {
  game = new Match([{ id: 'local', name: 'Tester' }], 0, () => {}, 'Normal')
  const w = role('Warden')
  let peek = false
  for (let t = 5000; t < 55500; t += 1000 / 60) {
    const before = { x: w.x, z: w.z }
    game.tick(t)
    if (t < 50000) {
      assert(w.z >= 0.2)
      if (game.state.doors[0] > 0.08) peek = true
    }
    assert(Math.hypot(w.x - before.x, w.z - before.z) < 0.12)
  }
  assert(peek)
  assert(w.z < -0.4, 'Warden should have physically entered')
})
test('switch uses authoritative aim and duplicate presses are debounced', () => {
  const m = begin(),
    p = role('Saboteur')
  look(p, -1.14, -1.05, { x: -1.162, y: 1.37, z: -0.092 })
  m.act(p.id, 'use')
  assert(m.state.light)
  m.act(p.id, 'use')
  assert(m.state.light)
  assert.equal(m.peak, 12)
})
test('new spawn leaves clearance for opening while an obstruction stops the door', () => {
  const m = begin()
  for (let f = 0; f <= 100; f++) assert(m.physics.swing(0, f / 100, m.state.players))
  const p = role('Hosteler')
  Object.assign(p, { x: 0, z: -1.25 })
  let blocked = false
  for (let f = 100; f >= 0; f--)
    if (!m.physics.swing(0, f / 100, m.state.players)) {
      blocked = true
      break
    }
  assert(blocked)
})

test('all four opposite doors open and let a player walk into the room', () => {
  const m = begin(),
    p = role('Hosteler')
  let seq = 0
  for (const [i, r] of wing.entries()) {
    const z = 1.6
    look(p, r.x, z, hinge(5 + i, 0))
    Object.assign(p, { vx: 0, vz: 0 })
    m.physics.characters.get(p.id)!.setTranslation({ x: p.x, y: 0.9, z })
    m.act(p.id, 'use')
    ticks(52)
    assert.equal(m.state.doors[i + 5], 1)
    for (let j = 0; j < 6; j++) {
      m.input(p.id, { ...idle, seq: ++seq, yaw: Math.PI, forward: 1 })
      ticks(10)
    }
    assert(p.z > 3.5, 'room ' + r.number + ' z=' + p.z)
  }
})
test('finding all eight allows a shove, the stolen key transfers and each Hosteler must run out', () => {
  const m = begin(),
    s = m.state
  const [p, second, third] = s.players.filter((q) => m.roles.get(q.id) === 'Hosteler')
  for (const item of s.items) {
    assert.equal(s.keyOwner, '')
    item.foundAt = s.time
    m.physics.take(item, p)
    look(p, -2, -2.9, { x: -3.26, y: 0.3, z: -2.9 }, true)
    m.act(p.id, 'use')
    assert.equal(item.state, 'HIDDEN')
    s.time += 250
  }
  assert.equal(s.keyOwner, '')
  const w = role('Warden')
  Object.assign(w, { x: 4, z: 1.57 })
  look(p, 2.8, 1.57, eye(w))
  m.act(p.id, 'use')
  assert.equal(s.keyOwner, p.id)
  assert(s.entry)
  look(third, 6.05, 1.57, exitPoint)
  m.act(third.id, 'use')
  assert(!third.escaped && !s.unlocked)
  m.disconnect(p.id)
  assert.equal(s.keyOwner, second.id)
  look(second, 6.05, 1.57, exitPoint)
  m.act(second.id, 'use')
  assert(s.unlocked && !second.escaped && !third.escaped)
  second.x = 6.8
  ticks(20)
  assert(second.escaped)
  s.time += 250
  third.x = 6.8
  ticks(20)
  assert(third.escaped)
  m.tick(95000)
  assert(m.summary(second.id).won && m.summary(third.id).won)
  assert(!m.summary(p.id).won && !m.summary(role('Warden').id).won)
})
for (const expired of [false, true])
  test('private report, line of sight and catch window expired=' + expired, () => {
    const recipients: string[] = []
    game = new Match(
      Array.from({ length: 5 }, (_, i) => ({ id: String(i), name: 'Test' + i })),
      0,
      () => {},
      undefined,
      (id) => recipients.push(id),
    )
    const m = game,
      s = m.state
    m.tick(50000)
    const p = role('Hosteler'),
      sab = role('Saboteur'),
      w = role('Warden')
    Object.assign(p, { x: 0, z: -1.9 })
    look(sab, 0, 1, eye(p))
    m.act(sab.id, 'use')
    assert.equal(recipients.length, 0)
    s.time += 250
    look(sab, -1, -1.9, eye(p))
    m.act(sab.id, 'use')
    assert.deepEqual(recipients, [w.id, sab.id])
    assert(!JSON.stringify(s).includes('reported'))
    if (expired) s.time += 12001
    look(w, 1, -1.9, eye(p))
    m.act(w.id, 'use')
    assert.equal(p.caught, !expired)
    m.tick(95000)
    assert.equal(m.summary(sab.id).won, !expired)
  })

test('each wing mattress supports both pickup and crouched hiding', () => {
  const m = begin(),
    p = role('Hosteler')
  ticks(60)
  for (const room of wing) {
    const item = m.state.items.find((i) => Math.abs(i.x - room.bed) < 0.22 && i.z > 3)!
    assert(item, 'missing item in ' + room.number)
    look(p, room.x, 5.85, item)
    m.act(p.id, 'use')
    assert.equal(item.owner, p.id)
    m.state.time += 250
    look(p, room.x, 5.85, { x: room.bed, y: 0.3, z: 5.85 }, true)
    m.act(p.id, 'use')
    assert.equal(item.spot, room.number + ' bed')
    m.state.time += 250
  }
})

test('the Warden can seize the key holder but cannot stop the next Hosteler using the key', () => {
  const m = begin(),
    s = m.state,
    w = role('Warden')
  const [holder, next] = s.players.filter((p) => m.roles.get(p.id) === 'Hosteler')
  s.entry = true
  s.keyOwner = holder.id
  Object.assign(holder, { x: 4, z: 1.57 })
  look(w, 5.2, 1.57, eye(holder))
  m.act(w.id, 'use')
  assert(holder.caught)
  assert.equal(s.keyOwner, next.id)
  look(holder, 6, 1.57, exitPoint)
  m.act(holder.id, 'use')
  assert(!s.unlocked)
  look(next, 6, 1.57, exitPoint)
  m.act(next.id, 'use')
  assert(s.unlocked && !next.escaped)
  next.x = 6.8
  ticks(20)
  assert(next.escaped)
  s.time += 250
  look(w, 5.2, 1.57, eye(next))
  m.act(w.id, 'use')
  assert(!next.caught)
})
test('practice Warden leaves the player-opened doorway clear before inspection', () => {
  game = new Match([{ id: 'local', name: 'Tester' }], 0, () => {}, 'Normal')
  game.tick(5000)
  const p = role('Hosteler')
  look(p, 0.87, -0.94, { x: 0, y: 1.2, z: 0.1 })
  game.act(p.id, 'use')
  ticks(400)
  assert.equal(Math.abs(game.state.doors[0]), 1)
})

test('practice pause freezes simulation, input and inspection until resumed', () => {
  game = new Match([{ id: 'local', name: 'Tester' }], 0, () => {}, 'Easy')
  game.tick(5000)
  game.pause(true, 5010)
  const before = structuredClone(game.state)
  game.input('local', { ...idle, seq: 1, forward: 1 })
  game.act('local', 'flash')
  assert.equal(game.tick(120000), undefined)
  assert.deepEqual(game.state, before)
  game.pause(false, 120000)
  game.tick(120020)
  assert.equal(game.state.time, 5020)
  assert(!game.state.entry)
  assert.equal(role('Hosteler').ack, 0)
  role('Hosteler').caught = true
  assert.equal(game.tick(120040), 'results')
  assert.equal(game.summary('local').result, 'Caught')
  assert.equal(game.tick(130040), 'destroy')
})
test('multiplayer ignores pause and waits only for unresolved Hostelers', () => {
  const m = begin(6)
  m.pause(true, 5000)
  const students = m.state.players.filter((p) => m.roles.get(p.id) === 'Hosteler')
  students[0].escaped = true
  students[1].caught = true
  students[2].caught = true
  m.disconnect(students[3].id)
  assert.equal(m.tick(5500), undefined)
  assert.equal(m.state.time, 5500)
  students[3].escaped = true
  assert.equal(m.tick(5550), 'results')
  assert(m.summary(students[3].id).won)
  assert(!m.summary(role('Warden').id).won)
  assert.equal(m.state.ends, 5550 + RULES.results)
})
test('a use packet takes the latest validated aim across a tick boundary', () => {
  const m = begin()
  const p = role('Hosteler')
  look(p, -1.14, -1.05, { x: -1.162, y: 1.37, z: -0.092 })
  m.input(p.id, { ...idle, yaw: p.yaw, pitch: p.pitch, seq: 1 })
  p.pitch = p.yaw = 0
  m.state.time += 17
  m.act(p.id, 'use', 'switch:0')
  assert(m.state.light)
})

test('opening 207 mid-peek cancels the pose and releases the door until inspection', () => {
  game = new Match([{ id: 'local', name: 'Tester' }], 0, () => {}, 'Normal')
  game.tick(5000)
  const p = role('Hosteler'),
    w = role('Warden'),
    s = game.state
  while (s.time < 48000 && s.doors[0] < 0.125) ticks(1)
  assert.equal(w.action, 'Peek_through_door')
  look(p, p.x, p.z, hinge(0, s.doors[0]))
  game.act(p.id, 'use', 'door:0')
  assert.equal(w.action, '')
  for (let n = 0; n < 120; n++) {
    ticks(1)
    assert.notEqual(w.action, 'Peek_through_door')
    assert.equal(game.goals[0], 1)
  }
  assert(Math.abs(w.x) > 1.15 && w.z > 1)
  assert.equal(s.doors[0], 1)
  look(p, p.x, p.z, hinge(0, 1))
  game.act(p.id, 'use', 'door:0')
  ticks(100)
  assert.equal(s.doors[0], 0)
  game.tick(50000)
  ticks(330)
  assert(w.z < -0.4, 'Warden should still enter after inspection')
})
test('a sprinting Warden and student stop, slide and separate in both simulation and prediction', () => {
  const m = begin(),
    p = role('Hosteler'),
    w = role('Warden')
  for (const q of [p, w]) {
    const x = q.warden ? 1.6 : -1.6,
      z = 1.5
    Object.assign(q, { x, z, yaw: (Math.sign(x) * Math.PI) / 2 })
    m.physics.characters.get(q.id)!.setTranslation({ x, y: 0.9, z })
  }
  const gap = () => Math.hypot(p.x - w.x, p.z - w.z)
  for (let i = 1; i <= 90; i++) {
    for (const q of [p, w]) m.input(q.id, { ...idle, seq: i, forward: 1, yaw: q.yaw, sprint: true })
    ticks(1)
    assert(gap() >= wardenClearance - 0.00001)
    assert(p.x < w.x)
  }
  assert(gap() < wardenClearance + 0.01)
  const slide = predict(p, 0.1, 0.1, [], [w])
  assert(Math.abs(p.x - slide.x) < 0.01 && slide.z > p.z + 0.09)
  assert(predict(p, 0.1, 0, [], [{ ...w, online: false }]).x > p.x + 0.09)
  m.input(p.id, { ...idle, seq: 91, forward: -1, yaw: p.yaw })
  m.input(w.id, { ...idle, seq: 91, forward: -1, yaw: w.yaw })
  ticks(16)
  assert(gap() > 1.1)
})

for (const [index, level] of difficulties.entries()) {
  test(level + ' uses its own deadline, with one bonus per unique item and independent inspection', () => {
    game = new Match([{ id: 'local', name: 'Student' }], 0, () => {}, level)
    const s = game.state,
      p = role('Hosteler')
    const end = RULES.reveal + [300000, 180000, 90000, 60000][index]
    game.tick(RULES.reveal)
    assert.equal(s.ends, end)
    const item = s.items.find((i) => Math.abs(i.x + 0.44) < 0.15 && i.z < -5.9)!
    const original = { ...item }
    look(p, 0, -4.55, item)
    game.act(p.id, 'use', 'pick:' + item.id)
    assert.equal(item.owner, p.id)
    assert.equal(s.ends, end + 10000)
    s.time += 250
    game.act(p.id, 'drop')
    assert.equal(item.owner, '')
    Object.assign(item, { x: original.x, y: original.y, z: original.z })
    s.time += 250
    game.act(p.id, 'use', 'pick:' + item.id)
    assert.equal(item.owner, p.id)
    assert.equal(s.ends, end + 10000)
    game.tick(49999)
    assert(!s.entry)
    game.tick(50000)
    assert(s.entry)
    game.tick(end + 1)
    assert.equal(s.phase, 'playing')
    assert.equal(game.tick(end + 10000), 'results')
    assert.equal(game.summary(p.id).found, 1)
  })
}

test('only a Hosteler in reach and in sight can push, once, with collision-safe recoil', () => {
  const m = begin(),
    s = m.state,
    w = role('Warden')
  const [a, b] = s.players.filter((q) => m.roles.get(q.id) === 'Hosteler')
  Object.assign(w, { x: 0, z: 0.93 })
  look(a, 0, -0.66, eye(w))
  s.items.forEach((i) => (i.foundAt = s.time))
  const push = 'push:' + s.players.indexOf(w)
  m.act(a.id, 'use', push)
  assert(!s.keyOwner)
  Object.assign(w, { x: 6.42, z: 1.56 })
  m.physics.characters.get(w.id)!.setTranslation({ x: w.x, y: 0.9, z: w.z })
  const sab = role('Saboteur')
  look(sab, 5, 1.56, eye(w))
  m.act(sab.id, 'use', push)
  assert(!s.keyOwner)
  s.time += 250
  look(a, 2, 1.56, eye(w))
  m.act(a.id, 'use', push)
  assert(!s.keyOwner)
  s.time += 250
  look(a, 5, 1.56, eye(w))
  look(b, 5, 1.63, eye(w))
  s.items[0].foundAt = undefined
  m.act(b.id, 'use', push)
  assert(!s.keyOwner)
  s.items[0].foundAt = s.time
  s.time += 250
  m.physics.take(s.items[0], a)
  m.act(a.id, 'use', push)
  m.act(b.id, 'use', push)
  assert.equal(s.keyOwner, a.id)
  assert.equal(s.items[0].owner, '')
  assert.equal(w.action, 'Stagger')
  look(w, w.x, w.z, eye(a))
  m.act(w.id, 'use')
  assert(!a.caught)
  ticks(45)
  assert(w.x > 6.5 && w.x < 7, 'Warden stops at gate ' + w.x)
  assert(!s.unlocked)
  ticks(100)
  Object.assign(a, { x: w.x - 1.25, z: w.z })
  look(w, w.x, w.z, eye(a))
  m.act(w.id, 'use')
  assert(a.caught)
  assert.equal(s.keyOwner, b.id)
})

test('an offline Warden cannot strand the team after reconnect grace', () => {
  const m = begin(),
    s = m.state,
    w = role('Warden')
  m.disconnect(w.id)
  s.items.forEach((i) => (i.foundAt = s.time))
  m.tick(5000 + RULES.reconnect - 1)
  assert(!s.keyOwner)
  m.tick(5000 + RULES.reconnect)
  assert.equal(m.roles.get(s.keyOwner), 'Hosteler')
})

test('catching someone else does not give the Saboteur a win', () => {
  const m = begin()
  m.tick(50000)
  const [reported, other] = m.state.players.filter((p) => m.roles.get(p.id) === 'Hosteler')
  const w = role('Warden'),
    sab = role('Saboteur')
  Object.assign(reported, { x: 1, z: 1.6 })
  Object.assign(other, { x: 4, z: 1.6 })
  look(sab, 0, 1.6, eye(reported))
  m.act(sab.id, 'use')
  assert(m.reported.has(reported.id))
  m.physics.take(m.state.items[2], other)
  look(w, 5.17, 1.6, eye(other))
  m.act(w.id, 'use')
  assert(other.caught)
  m.tick(95000)
  assert(!m.summary(sab.id).won)
  assert(!m.summary(w.id).saboteurWon)
  assert(m.summary(w.id).won)
})

test('a confirmed report and an individual escape can both win without sharing identities', () => {
  const m = begin()
  m.tick(50000)
  const [victim, runner] = m.state.players.filter((p) => m.roles.get(p.id) === 'Hosteler')
  const w = role('Warden'),
    sab = role('Saboteur')
  Object.assign(victim, { x: 2, z: 1.56 })
  look(sab, 1, 1.56, eye(victim))
  m.act(sab.id, 'use')
  look(w, 3.22, 1.56, eye(victim))
  m.act(w.id, 'use')
  assert(victim.caught)
  m.state.keyOwner = runner.id
  Object.assign(runner, { x: 6.8, z: 1.56 })
  ticks(24)
  assert(runner.escaped)
  m.tick(95000)
  assert(m.summary(runner.id).won && m.summary(sab.id).won)
  assert(m.summary(runner.id).saboteurWon && !m.summary(w.id).won)
  assert(!JSON.stringify(m.summary(runner.id)).includes(sab.name))
})

function place(p: Player, x: number, z: number) {
  Object.assign(p, { x, z, vx: 0, vz: 0, yaw: 0, y: 0.009 })
  game.physics.characters.get(p.id)!.setTranslation({ x, y: 0.899, z })
}
test('both characters can slide from every angle of body contact', () => {
  const m = begin()
  const a = role('Hosteler'),
    b = role('Warden')
  for (const q of m.state.players) q.online = q === a || q === b
  const boxes = solids(m.state.doors)
  for (const [p, w] of [
    [a, b],
    [b, a],
  ])
    for (let j = 0; j < 360; j++) {
      const angle = (j * Math.PI) / 180,
        x = Math.cos(angle),
        z = Math.sin(angle)
      const sx = (x - z) * 0.7,
        sz = (x + z) * 0.7
      place(p, 0, -2.5)
      place(w, x * wardenClearance, z * wardenClearance - 2.5)
      const r = predict(p, 0.02 * sx, 0.02 * sz, boxes, [w])
      assert(Math.hypot(r.x, r.z + 2.5) > 0.005, 'prediction ' + j)
      assert(m.physics.move(p, { ...idle, forward: -sz, right: sx }, 0) > 0.002, 'simulation ' + j)
      for (const q of [r, p]) assert(Math.hypot(q.x - w.x, q.z - w.z) >= wardenClearance - 1e-6)
    }
})
test('backing away from a wall responds on the first frame for either role', () => {
  const m = begin()
  for (const p of [role('Hosteler'), role('Warden')]) {
    place(p, 1.6, -1)
    for (let i = 0; i < 65; i++) m.physics.move(p, { ...idle, forward: -1, sprint: true }, 0)
    const before = p.z
    m.physics.move(p, { ...idle, forward: 1 }, 0)
    assert(p.z < before - 0.003)
    place(p, -3, 1.5)
  }
})
test('blocked door signals the obstruction and resumes as the player backs out', () => {
  const m = begin(),
    p = role('Hosteler')
  place(p, 0, -0.55)
  m.goals[0] = 1
  ticks(60)
  assert.equal(p.blockingDoor, 0)
  for (let i = 1; i <= 65; i++) {
    m.input(p.id, { ...idle, seq: i, forward: 1 })
    ticks(1)
  }
  assert.equal(p.blockingDoor, undefined)
  assert.equal(m.state.doors[0], 1)
})
test('an empty-handed Hosteler is given space after inspection', () => {
  game = new Match([{ id: 'local', name: 'Test' }], 0, () => {}, 'Normal')
  game.state.entry = true
  const w = role('Warden'),
    p = role('Hosteler')
  let yielded = false
  for (let i = 0; i < 430; i++) {
    game.tick(RULES.reveal + (i * 1000) / 60)
    if (game.brain?.mode === 'Give way') yielded = true
    assert(!p.caught)
    if (yielded && Math.hypot(p.x - w.x, p.z - w.z) > 1.7) return
  }
  assert.fail('AI did not yield and separate')
})
for (const [i, r] of wing.entries()) {
  test('Warden clears room ' + r.number + ' door and reaches 207 around the bed', () => {
    game = new Match([{ id: 'local', name: 'Test' }], 0, () => {}, 'Normal')
    const w = role('Warden'),
      p = role('Hosteler')
    place(w, r.x, 3.86)
    place(p, 0, -3)
    for (const item of game.state.items) item.foundAt = 1
    game.state.entry = true
    for (let tick = 0; tick < 660; tick++) {
      const { x, z } = w
      game.tick(RULES.reveal + (tick * 1000) / 60)
      assert(Math.hypot(w.x - x, w.z - z) < 0.08)
      if (Math.hypot(w.x - p.x, w.z - p.z) < 1.45) break
    }
    assert.equal(game.state.doors[5 + i], 1)
    assert(Math.hypot(w.x - p.x, w.z - p.z) < 1.45)
    assert(!p.caught)
  })
}
test('bottle breaks once on impact, stays evidence and cleanup does not grant the key', () => {
  const m = begin(),
    s = m.state,
    p = role('Hosteler')
  const bottle = s.items.find((i) => items[i.id].sound === 'glass')!
  const events: string[] = []
  m.sound = (e) => events.push(e.kind)
  ticks(90)
  assert.equal(bottle.brokenAt, undefined)
  m.physics.take(bottle, p)
  Object.assign(p, { x: 0, z: -2, yaw: 0, pitch: 0 })
  m.act(p.id, 'drop')
  ticks(9)
  assert.equal(bottle.brokenAt, undefined)
  ticks(90)
  assert.equal(events.filter((k) => k === 'shatter').length, 1)
  assert.equal(m.physics.bodies[bottle.id].isEnabled(), false)
  assert(bottle.y < 0.04)
  assert.equal(bottle.state, 'EXPOSED')
  assert(m.peak >= 44)
  for (const item of s.items) if (item !== bottle) item.state = 'HIDDEN'
  look(p, 0, -2, bottle)
  assert.equal(target(p, s, 'Hosteler')?.op, 'clean')
  assert.notEqual(target(p, s, 'Saboteur')?.op, 'clean')
  m.act(p.id, 'use', 'pick:' + bottle.id)
  assert.equal(bottle.state, 'EXPOSED')
  ticks(16)
  look(p, 0, -2, bottle)
  m.act(p.id, 'use', 'clean:' + bottle.id)
  assert.equal(bottle.state, 'HIDDEN')
  assert.equal(s.keyOwner, '')
  assert.equal(m.hides.get(p.id), 1)
  ticks(16)
  m.act(p.id, 'use', 'clean:' + bottle.id)
  assert.equal(m.hides.get(p.id), 1)
})

test('opening from inside and walking immediately clears every frame for either role', () => {
  const m = begin()
  const s = m.state
  s.entry = true
  for (const p of [role('Hosteler'), role('Warden')]) {
    for (const q of s.players) q.online = q === p
    for (const i of [0, 5, 6, 7, 8]) {
      const x = i ? wing[i - 5].x : 0
      const yaw = i ? 0 : Math.PI
      const z = i ? 3.58 : -0.58
      place(p, x, z)
      let seq = p.ack + 1
      m.input(p.id, { ...idle, seq: seq++, yaw, pitch: -0.32 })
      m.act(p.id, 'use', 'door:' + i)
      assert.equal(m.goals[i], -1, 'push away ' + i)
      for (let j = 0; j < 51; j++) {
        m.input(p.id, { ...idle, seq: seq++, yaw, forward: 1 })
        ticks(1)
      }
      assert.equal(s.doors[i], -1)
      assert(p.z > 0.42 && p.z < 2.59, 'through ' + i + ' z=' + p.z)
      m.goals[i] = 0
      place(p, 6, 1.6)
      m.input(p.id, { ...idle, seq: seq++ })
      ticks(50)
      assert.equal(s.doors[i], 0)
    }
  }
})
test('a player across the door and the opposite leaf reserve clearance in the hall', () => {
  const m = begin(),
    p = role('Hosteler'),
    w = role('Warden')
  place(w, 0, 0.74)
  look(p, 0, -1, hinge(0, 0))
  m.act(p.id, 'use', 'door:0')
  assert.equal(m.goals[0], 1)
  m.goals[0] = 0
  m.state.time += 250
  place(w, 4, 1.4)
  m.goals[6] = -1
  m.act(p.id, 'use', 'door:0')
  assert.equal(m.goals[0], 1)
})

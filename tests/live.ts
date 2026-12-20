import { io, type Socket } from 'socket.io-client'
import { strict as assert } from 'node:assert'
import { once } from 'node:events'
import type { Lobby, Role, State } from '../shared/game'
import { RULES, idle } from '../shared/game'
const url = process.env.TEST_SERVER || 'http://localhost:5173'
const open = () => io(url, { forceNew: true, transports: ['websocket'], reconnection: false })
const wait = async (s: Socket, k: string) => (await once(s as any, k))[0]
const delay = (ms: number) => new Promise((r) => setTimeout(r, ms))
async function session(n: number) {
  const clients = Array.from({ length: n }, open)
  try {
    let lobby: Lobby | undefined
    clients[0].on('lobby', (l) => (lobby = l))
    const members: { id: string }[] = []
    for (const [i, c] of clients.entries()) {
      const ack = wait(c, 'member')
      c.emit('enter', {
        mode: i ? 'join' : 'create',
        six: n === 6,
        thirdPerson: n === 6,
        code: lobby?.code,
        name: 'Tester ' + i,
      })
      members.push(await ack)
      c.emit('ready')
      await delay(100)
    }
    const code = lobby!.code
    assert.equal(lobby!.players.length, n)
    const roles = Promise.all(clients.map((c) => wait(c, 'role')))
    const start = Date.now()
    clients[0].emit('start')
    const info = await roles
    assert.deepEqual(info.map((r) => r.role).sort(), [...Array(n - 2).fill('Hosteler'), 'Saboteur', 'Warden'])
    assert(info.every((r) => r.thirdPerson === (n === 6)))
    const initial = info[0].state as State
    let bytes = 0
    const times: number[] = [],
      results = Promise.all(clients.map((c) => wait(c, 'results')))
    let first = 0,
      entry = 0
    const states: State[] = []
    clients.forEach((c, i) =>
      c.on('snapshot', (s: State) => {
        if (s.phase === 'playing' && !first) first = s.time
        if (s.entry && !entry) entry = s.time
        if (i === 0) {
          times.push(s.time)
          bytes += Buffer.byteLength(JSON.stringify(s))
        }
        assert(!JSON.stringify(s).includes('Saboteur'))
        assert(!s.players.some((p) => 'role' in p))
        states[i] = s
      }),
    )
    const late = open()
    late.emit('enter', { name: 'late', mode: 'join', code })
    assert.match(await wait(late, 'issue'), /progress/)
    late.disconnect()
    console.log(n, 'private roles, admission, countdown OK')
    await delay(5300)
    clients[0].emit('act', { command: 'flash', seq: 1 })
    clients[0].emit('act', { command: 'flash', seq: 1 })
    for (let seq = 1; seq <= 24; seq++) {
      clients.forEach((c, i) =>
        setTimeout(
          () => c.emit('input', { ...idle, seq, forward: 1, yaw: 1.2, pitch: -0.3, crouch: true }),
          i * 25,
        ),
      )
      await delay(50)
    }
    await delay(300)
    for (const s of states) {
      const p = s.players.find((p) => p.id === members[0].id)!
      assert.equal(p.flash, !initial.players.find((q) => q.id === p.id)!.flash)
      assert.equal(p.yaw, 1.2)
      assert(s.players.every((q) => q.ack === 24))
    }
    const reports = await results
    assert.equal(reports[0].ends, initial.ends + RULES.duration + RULES.results)
    assert(Math.abs(Date.now() - start - 95000) < 500)
    assert(Math.abs(entry - initial.ends - 45000) < 130)
    assert(Math.abs(first - initial.ends) < 130)
    assert(times.length >= 1700, 'Snapshot count ' + times.length)
    reports.forEach((r, i) => {
      assert.equal(r.role, info[i].role)
      assert(!('players' in r) && !JSON.stringify(r).includes('Tester'))
    })
    console.log('State payload bytes', bytes)
    console.log(n, 'players, 90 seconds complete, normal entry, snapshots', times.length)
    clients[0].emit('enter', { mode: 'join', name: 'late', code })
    assert.match(await wait(clients[0], 'issue'), /not found/)
    console.log(n, 'players, private results and immediate invalidation OK')
  } finally {
    clients.forEach((c) => c.close())
  }
}
const timeout = setTimeout(() => {
  console.error('Timed out')
  process.exit(1)
}, 118000)
await session(Number(process.env.PLAYERS || 5))
clearTimeout(timeout)

import { randomBytes, randomInt } from 'node:crypto'
import { networkInterfaces } from 'node:os'
import { type Server, type Socket } from 'socket.io'
import { RULES, difficulties, type Difficulty, type Lobby } from '../../shared/game'
import { Match } from './match'
import { ready } from './physics'

type Member = {
  id: string
  secret: string
  name: string
  socket?: Socket
  ready: boolean
  left: number
  serial: number
}
type Room = {
  code: string
  host: string
  players: Member[]
  link: string
  match?: Match
  modified: number
  practice?: Difficulty
  difficulty: Difficulty
  capacity: number
  thirdPerson: boolean
  steps: number
}
const round = (n: number) => Math.round(n * 10000) / 10000
const codeChars = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'
function makeCode() {
  return Array.from({ length: 5 }, () => codeChars[randomInt(codeChars.length)]).join('')
}
function invitation(origin: string, code: string) {
  const url = new URL(process.env.INVITE_ORIGIN || origin)
  if (['localhost', '127.0.0.1', '[::1]'].includes(url.hostname) && !process.env.INVITE_ORIGIN) {
    const ips = Object.entries(networkInterfaces()).flatMap(([dev, addrs]) =>
      (addrs || [])
        .filter(
          (a) =>
            !a.internal &&
            a.family === 'IPv4' &&
            /^(192\.168\.|10\.|172\.(1[6-9]|2\d|3[01])\.)/.test(a.address),
        )
        .map((a) => ({ dev, ip: a.address })),
    )
    const lan = ips.find((a) => a.dev === 'en0') || ips[0]
    if (lan) url.hostname = lan.ip
  }
  return url.origin + '/?room=' + code
}
export async function register(io: Server) {
  await ready
  const rooms = new Map<string, Room>()
  function lobby(r: Room) {
    const l: Lobby = {
      code: r.code,
      host: r.host,
      link: r.link,
      practice: !!r.practice,
      difficulty: r.difficulty,
      capacity: r.capacity,
      thirdPerson: r.thirdPerson,
      players: r.players.map(({ id, name, ready, socket }) => ({ id, name, ready, online: !!socket })),
    }
    io.to(r.code).emit('lobby', l)
  }
  function destroy(r: Room, reason = '') {
    if (!r.match?.results) io.to(r.code).emit('closed', reason)
    for (const m of r.players) {
      if (m.socket) {
        m.socket.data.member = undefined
        m.socket.data.room = undefined
        m.socket.leave(r.code)
      }
      m.name = m.id = m.secret = ''
      m.socket = undefined
    }
    r.match?.dispose()
    r.match = undefined
    r.players.length = 0
    rooms.delete(r.code)
    r.code = r.host = r.link = ''
  }
  function welcome(r: Room, m: Member) {
    const s = m.socket!
    s.data.room = r
    s.data.member = m
    s.join(r.code)
    s.emit('member', { code: r.code, id: m.id, secret: m.secret })
    if (r.match) {
      r.match.transferKey()
      s.emit('role', { role: r.match.roles.get(m.id), state: r.match.state, thirdPerson: r.thirdPerson })
    } else lobby(r)
  }
  function begin(r: Room) {
    r.match = new Match(
      r.players,
      Date.now(),
      (e, exceptPlayer) => {
        const room = io.to(r.code)
        const skip = exceptPlayer && r.players.find((member) => member.id === exceptPlayer)?.socket?.id
        if (skip) room.except(skip).emit('sound', e)
        else room.emit('sound', e)
      },
      r.practice,
      (id, report) => r.players.find((p) => p.id === id)?.socket?.emit('report', report),
      r.difficulty,
    )
    for (const p of r.players)
      p.socket?.emit('role', {
        role: r.match.roles.get(p.id),
        state: r.match.state,
        thirdPerson: r.thirdPerson,
      })
  }
  function leave(s: Socket, final: boolean) {
    const r: Room = s.data.room,
      m: Member = s.data.member
    if (!r || !m || m.socket !== s) return
    s.leave(r.code)
    s.data.member = s.data.room = undefined
    m.socket = undefined
    m.left = Date.now()
    r.modified = m.left
    if (final) m.secret = ''
    if (r.match) r.match.disconnect(m.id)
    else {
      if (final) r.players = r.players.filter((x) => x !== m)
      if (r.host === m.id) r.host = r.players.find((p) => p.socket)?.id || ''
      lobby(r)
    }
    if (!r.players.some((p) => p.socket || p.secret)) destroy(r)
  }
  io.on('connection', (s) => {
    let budget = 100,
      stamp = Date.now()
    s.use((_, next) => {
      const time = Date.now()
      budget = Math.min(100, budget + (time - stamp) * 0.06)
      stamp = time
      if (budget >= 1) {
        budget--
        next()
      }
    })
    const fail = (reason: string) => s.emit('issue', reason)
    s.on('enter', (data = {}) => {
      if (s.data.member || !data) return
      const code = typeof data.code === 'string' ? data.code.trim().toUpperCase() : ''
      let r = rooms.get(code)
      if (data.secret) {
        const m = r?.players.find(
          (p) => p.secret === data.secret && !p.socket && p.left + RULES.reconnect > Date.now(),
        )
        if (!r || !m) return fail('The session has expired.')
        m.socket = s
        m.left = 0
        if (!r.host) r.host = m.id
        const p = r.match?.state.players.find((p) => p.id === m.id)
        if (p) p.online = true
        welcome(r, m)
        return
      }
      const name =
        typeof data.name === 'string'
          ? data.name
              .trim()
              .replace(/[\x00-\x1f\x7f]/g, '')
              .slice(0, 18)
          : ''
      if (!name) return fail('Enter a nickname.')
      const id = randomBytes(6).toString('hex')
      if (data.mode === 'create' || data.mode === 'practice') {
        let key = makeCode()
        while (rooms.has(key)) key = makeCode()
        const practice =
          data.mode === 'practice'
            ? difficulties.includes(data.difficulty)
              ? data.difficulty
              : 'Normal'
            : undefined
        const origin = s.handshake.headers.origin || 'http://localhost:' + (process.env.PORT || 5173)
        let link: string
        try {
          link = invitation(origin, key)
        } catch {
          return fail('Invalid invitation origin.')
        }
        r = {
          code: key,
          host: id,
          link,
          players: [],
          modified: Date.now(),
          practice,
          difficulty: practice ?? (difficulties.includes(data.difficulty) ? data.difficulty : 'Hard'),
          capacity: data.six === true ? RULES.maxPlayers : RULES.minPlayers,
          thirdPerson: !!practice || data.thirdPerson === true,
          steps: 0,
        }
        rooms.set(key, r)
      } else if (!r || r.practice) return fail('Room not found. Check the code.')
      else if (r.match) return fail('Inspection already in progress.')
      else if (r.players.length >= r.capacity) return fail('This room is full.')
      else if (r.players.some((p) => p.name.toLowerCase() === name.toLowerCase()))
        return fail('Nickname already in use.')
      const m: Member = {
        id,
        secret: randomBytes(24).toString('hex'),
        name,
        socket: s,
        ready: false,
        left: 0,
        serial: 0,
      }
      r.players.push(m)
      r.modified = Date.now()
      if (!r.host) r.host = m.id
      welcome(r, m)
      if (r.practice) begin(r)
    })
    s.on('ready', () => {
      const { room: r, member: m } = s.data
      if (!r || r.match) return
      m.ready = !m.ready
      r.modified = Date.now()
      lobby(r)
    })
    s.on('start', () => {
      const r: Room = s.data.room
      if (!r || r.match || r.host !== s.data.member.id) return
      if (r.players.length !== r.capacity || r.players.some((m) => !m.ready || !m.socket))
        return fail(
          r.capacity === 6
            ? 'All six players must be present and ready.'
            : 'All five players must be present and ready.',
        )
      begin(r)
    })
    s.on('pause', (paused) => {
      const r: Room | undefined = s.data.room
      if (!r?.practice || !r.match || typeof paused !== 'boolean') return
      r.match.pause(paused, Date.now())
      s.emit('snapshot', r.match.state)
    })
    s.on('input', (i) => s.data.room?.match?.input(s.data.member.id, i))
    s.on('act', (d) => {
      const m: Member = s.data.member
      if (
        !m ||
        !d ||
        !Number.isSafeInteger(d.seq) ||
        d.seq <= m.serial ||
        !['flash', 'use', 'drop'].includes(d.command)
      )
        return
      m.serial = d.seq
      s.data.room.match?.act(m.id, d.command, d.expected)
    })
    s.on('clock', () => s.emit('time', Date.now()))
    s.on('leave', () => leave(s, true))
    s.on('disconnect', () => leave(s, false))
  })
  // A monotonic accumulator drives fixed steps. Deadlines always use the original wall clock.
  let last = performance.now(),
    acc = 0
  const loop = setInterval(() => {
    const t = performance.now(),
      now = Date.now()
    acc = Math.min(200, acc + t - last)
    last = t
    while (acc >= 1000 / 60) {
      acc -= 1000 / 60
      for (const r of rooms.values()) {
        if (!r.match) {
          if (now - r.modified > 1000 * 60 * 30) {
            destroy(r, 'Room expired.')
            continue
          }
          const prev = r.players.length
          r.players = r.players.filter((m) => m.socket || now - m.left < RULES.reconnect)
          if (!r.players.length) destroy(r)
          else if (prev !== r.players.length) lobby(r)
          continue
        }
        const event = r.match.tick(now - Math.floor(acc))
        if (event === 'destroy' || !r.players.some((m) => m.socket || m.left + RULES.reconnect > now)) {
          destroy(r)
          continue
        }
        if (event === 'results') {
          for (const m of r.players) m.socket?.emit('results', r.match.summary(m.id))
          destroy(r)
        } else if (
          !r.match.state.paused &&
          r.match.state.phase !== 'results' &&
          ++r.steps % (RULES.hz / RULES.snapshots) === 0
        ) {
          // Keep the simulation in full precision. Submillimetre changes add no visible detail to the wire state.
          const state = r.match.state
          const snapshot = {
            ...state,
            players: state.players.map((p) => ({
              ...p,
              x: round(p.x),
              y: round(p.y),
              z: round(p.z),
              vx: round(p.vx),
              vz: round(p.vz),
              stamina: round(p.stamina),
              gait: round(p.gait ?? 0),
            })),
            items: state.items.map((i) => ({
              ...i,
              x: round(i.x),
              y: round(i.y),
              z: round(i.z),
              rot: i.rot.map(round),
            })),
            noise: round(state.noise),
            doors: state.doors.map(round),
          }
          // Encode once for the room. A slow transport may skip old poses, never role or result messages.
          io.to(r.code).volatile.emit('snapshot', snapshot)
        }
      }
    }
  }, 6)
  return {
    rooms,
    close() {
      clearInterval(loop)
      for (const r of rooms.values()) destroy(r)
    },
  }
}

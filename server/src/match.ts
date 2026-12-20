import { randomInt } from 'node:crypto'
import {
  RULES,
  canSteal,
  staggered,
  roundTimes,
  clamp,
  idle,
  type Report,
  type Summary,
  type Input,
  type Difficulty,
  type Item,
  type Player,
  type Role,
  type Results,
  type Sound,
  type State,
} from '../../shared/game'
import {
  exitPoint,
  items,
  escapePads,
  spawns,
  target,
  spots,
  hingeNames,
  hinge,
  horizontalDistance,
  locationOf,
} from '../../shared/scene'
import { Physics } from './physics'
import { Brain } from './ai'

function shuffled<T>(list: T[]) {
  const a = [...list]
  for (let i = a.length - 1; i > 0; i--) {
    const j = randomInt(i + 1)
    ;[a[i], a[j]] = [a[j], a[i]]
  }
  return a
}
export class Match {
  roles = new Map<string, Role>()
  inputs = new Map<string, Input>()
  lastInput = new Map<string, number>()
  actions = new Map<string, number>()
  steps = new Map<string, number>()
  hides = new Map<string, number>()
  state: State
  peak = 0
  early = false
  goals = hingeNames.map(() => 0)
  reported = new Map<string, number>()
  assisted = 0
  lastReport = -Infinity
  reportCount = 0
  private guardLeftAt?: number
  private pausedDuration = 0
  start: number
  physics: Physics
  brain?: Brain
  results?: Results
  constructor(
    roster: { name: string; id: string }[],
    now: number,
    public sound: (s: Sound, exceptPlayer?: string) => void,
    difficulty?: Difficulty,
    private notify: (id: string, report: Report) => void = () => {},
    round: Difficulty = difficulty ?? 'Hard',
  ) {
    this.start = now + RULES.reveal
    const ids = shuffled(roster.map((p) => p.id))
    if (difficulty) {
      this.brain = new Brain(difficulty)
      roster = [...roster, { id: 'ai', name: 'Superintendent' }]
    }
    let student = 0
    const players = roster.map(({ name, id }, skin) => {
      const warden = difficulty ? id === 'ai' : id === ids[0]
      this.roles.set(id, warden ? 'Warden' : !difficulty && id === ids[1] ? 'Saboteur' : 'Hosteler')
      const [x, z, yaw] = spawns[warden ? 5 : student++]
      const pitch = warden ? -0.1 : -0.096
      this.inputs.set(id, { ...idle, yaw, pitch })
      return {
        name,
        id,
        x,
        y: 0.009,
        z,
        yaw,
        pitch,
        skin: skin,
        warden,
        flash: warden,
        crouch: false,
        vx: 0,
        vz: 0,
        online: true,
        escaped: false,
        caught: false,
        stamina: 100,
        ack: 0,
        action: '',
        actionAt: 0,
      }
    })
    const places = shuffled(escapePads)
    const objects = items.map(({ h }, id): Item => {
      const [x, y, z] = places[id],
        a = Math.random() * 0.36 - 0.18
      return {
        id,
        x,
        y: y + h / 2 + 0.004,
        z,
        rot: [0, Math.sin(a / 2), 0, Math.cos(a / 2)],
        owner: '',
        spot: '',
        state: 'EXPOSED',
      }
    })
    this.state = {
      practice: !!difficulty,
      duration: roundTimes[round],
      inspectionAt: this.start + RULES.inspection,
      phase: 'reveal',
      time: now,
      ends: this.start,
      players,
      items: objects,
      noise: 0,
      entry: false,
      light: false,
      doors: this.goals.slice(),
      keyOwner: '',
      unlocked: false,
    }
    this.physics = new Physics(players, objects)
  }
  input(id: string, data: Input) {
    const prev = this.inputs.get(id)
    if (
      this.state.paused ||
      !prev ||
      !data ||
      !Number.isSafeInteger(data.seq) ||
      data.seq <= prev.seq ||
      ![data.forward, data.right, data.pitch, data.yaw].every(Number.isFinite)
    )
      return
    this.inputs.set(id, {
      seq: data.seq,
      forward: clamp(data.forward, -1, 1),
      right: clamp(data.right, -1, 1),
      yaw: data.yaw % (2 * Math.PI),
      pitch: clamp(data.pitch, -1.47, 1.47),
      crouch: data.crouch === true,
      sprint: data.sprint === true,
    })
    this.lastInput.set(id, this.state.time)
  }
  emit(source: { x: number; y: number; z: number }, kind: string, strength: number, exceptPlayer?: string) {
    const { x, y, z } = source
    this.sound({ source: { x, y, z }, kind, strength }, exceptPlayer)
  }
  noise(source: { x: number; y: number; z: number }, n: number, kind: string) {
    const s = this.state
    this.emit(source, kind, n)
    this.brain?.listen(source, n, s.time)
    s.noise = Math.min(100, s.noise + n)
    this.peak = Math.max(this.peak, s.noise)
    if (!s.entry && s.noise >= 100) {
      s.entry = this.early = true
      this.emit({ x: 0, y: 1, z: 0 }, 'alert', 30)
    }
  }
  act(id: string, command: string, expected?: string) {
    const s = this.state,
      p = s.players.find((q) => q.id === id)
    if (
      !p ||
      s.paused ||
      !p.online ||
      staggered(p, s.time) ||
      p.caught ||
      p.escaped ||
      s.phase !== 'playing' ||
      s.time - (this.actions.get(id) ?? -Infinity) < 180
    )
      return
    const role = this.roles.get(id)!,
      held = s.items.find((i) => i.owner === id)
    const animate = (clip: string) => {
      p.action = clip
      p.actionAt = s.time
    }
    this.actions.set(id, s.time)
    if (command === 'flash') {
      p.flash = !p.flash
      this.emit(p, 'click', 3)
      return
    }
    if (command === 'drop') {
      if (held && this.physics.drop(held, p, false, s.time)) animate('Drop')
      return
    }
    if (command !== 'use') return
    const facing = this.inputs.get(id)!
    if (this.lastInput.has(id)) {
      p.pitch = facing.pitch
      p.yaw = facing.yaw
    }
    const t = target(p, s, role)
    if (!t || t.op === 'hint' || (expected && expected !== t.op + ':' + t.id)) return
    switch (t.op) {
      case 'pick':
        if (role !== 'Hosteler') return
        p.targetId = t.id
        this.physics.take(s.items[t.id], p)
        if (s.items[t.id].foundAt === undefined) {
          s.items[t.id].foundAt = s.time
          s.duration += RULES.findBonus
          s.ends = this.start + s.duration
          if (canSteal(s)) {
            s.entry = true
            this.brain?.listen(p, 24, s.time)
            this.emit(p, 'keys', 12)
          }
        }
        animate('Pick_up')
        this.noise(p, 3, 'pickup')
        break
      case 'clean':
      case 'hide': {
        const clean = t.op === 'clean'
        const item = clean ? s.items[t.id] : held
        if (!item || role !== 'Hosteler') return
        if (clean) {
          if (held || item.brokenAt === undefined || item.state !== 'EXPOSED') return
          item.spot = 'Cleaned up'
        } else {
          Object.assign(item, { spot: t.spot, x: spots[t.id].x, y: spots[t.id].y, z: spots[t.id].z })
        }
        p.targetId = item.id
        item.state = 'HIDDEN'
        item.owner = ''
        this.hides.set(id, (this.hides.get(id) || 0) + 1)
        animate(clean ? 'Pick_up' : 'Hide_object')
        this.noise(p, 5, clean ? 'sweep' : 'hide')
        break
      }
      case 'door': {
        p.targetId = t.id
        const i = t.id,
          was = this.goals[i]
        const roomDoor = i === 0 || i >= 5
        this.goals[i] =
          roomDoor && p.warden && !s.entry
            ? was
              ? 0
              : 0.135
            : Math.abs(was) > 0.4
              ? 0
              : roomDoor
                ? this.doorDirection(i, p)
                : 1
        if (!p.warden && roomDoor) {
          const guard = s.players.find((q) => q.warden)!
          if (i === 0 && !s.entry) this.brain?.releaseDoor(guard)
          if (guard.action === 'Peek_through_door' && guard.targetId === i) {
            guard.action = ''
            guard.targetId = undefined
          }
        }
        animate(
          roomDoor ? (p.warden && !s.entry && !was ? 'Peek_through_door' : 'Open_door') : 'Open_almirah',
        )
        const origin = this.physics.doors[i].translation()
        if (p.warden) this.emit(origin, !roomDoor ? 'locker' : 'door', 8)
        else this.noise(origin, !roomDoor ? 7 : was ? 25 : 8, !roomDoor ? 'locker' : 'door')
        break
      }
      case 'switch':
        s.light = !s.light
        animate('Switch_light')
        this.noise(p, s.light ? 12 : 3, 'switch')
        break
      case 'push': {
        const guard = s.players[t.id]
        if (role !== 'Hosteler' || !guard?.warden || !guard.online || !canSteal(s)) return
        const dx = guard.x - p.x,
          dz = guard.z - p.z
        const range = Math.hypot(dx, dz)
        if (range < 0.01) return
        if (held && !this.physics.drop(held, p, false, s.time)) this.physics.recover(held)
        animate('Push')
        p.targetId = t.id
        guard.action = 'Stagger'
        guard.actionAt = s.time
        guard.targetId = undefined
        guard.vx = (8.4 * dx) / range
        guard.vz = (8.4 * dz) / range
        // Deflect him toward a jamb instead of pinning him in the exit.
        if (Math.abs(guard.z - exitPoint.z) < 0.85 && dx > Math.abs(dz)) {
          guard.vx *= 0.55
          guard.vz = (guard.z < exitPoint.z ? -1 : 1) * 7.6
        }
        s.keyOwner = id
        s.entry = true
        this.emit(guard, 'push', 28)
        this.emit(p, 'keys', 22)
        break
      }
      case 'exit': {
        if (role !== 'Hosteler' || (!s.unlocked && s.keyOwner !== id)) return
        this.openGate(p)
        break
      }
      case 'report': {
        const other = s.players[t.id]
        if (role !== 'Saboteur' || this.roles.get(other.id) !== 'Hosteler') return
        if (s.time - this.lastReport < 4000) {
          this.notify(id, {
            name: 'Radio cooling down',
            location: 'Wait ' + Math.ceil((this.lastReport + 4000 - s.time) / 1000) + 's',
            until: this.lastReport + 4000,
          })
          return
        }
        this.reportCount++
        this.lastReport = s.time
        const until = s.time + 12000
        this.reported.set(other.id, until)
        const report = { name: other.name, location: locationOf(other), until }
        this.notify(s.players.find((q) => q.warden)!.id, report)
        this.notify(id, { ...report, name: 'Reported ' + other.name, until: s.time + 4000 })
        break
      }
      case 'catch': {
        const victim = s.players[t.id]
        const item = s.items.find((i) => i.owner === victim.id)
        const reported = (this.reported.get(victim.id) ?? 0) > s.time
        if (this.roles.get(victim.id) !== 'Hosteler' || (!item && !reported && !s.keyOwner && !s.unlocked)) {
          this.notify(id, {
            name: 'No active evidence',
            location: 'Check reports or items',
            until: s.time + 1400,
          })
          return
        }
        if (reported) this.assisted++
        victim.caught = true
        victim.flash = false
        if (item && !this.physics.drop(item, victim, false, s.time)) this.physics.recover(item)
        this.transferKey()
        animate('Catch')
        // The victim hears the synchronized film mix. Witnesses still hear the room cue.
        this.emit(p, 'caught', 45, victim.id)
      }
    }
  }
  private doorDirection(i: number, p: Player) {
    const s = this.state
    // Finish an existing swing (including a peek) on its original side.
    if (s.doors[i]) return Math.sign(s.doors[i])
    const inside = i === 0 ? p.z < 0.1 : p.z > 3.04
    if (!inside) return 1
    // Opposite outward leaves would pinch the corridor between 206 and 207.
    if (
      (i === 0 && (s.doors[6] < 0 || this.goals[6] < 0)) ||
      (i === 6 && (s.doors[0] < 0 || this.goals[0] < 0))
    )
      return 1
    for (let n = 1; n <= 20; n++) {
      const leaf = hinge(i, -n / 20)
      if (
        s.players.some(
          (q) => q !== p && q.online && !q.caught && !q.escaped && horizontalDistance(q, leaf) < 0.36,
        )
      )
        return 1
    }
    return -1
  }
  private openGate(p: Player) {
    const s = this.state
    if (s.keyOwner !== p.id || s.unlocked) return
    s.openedAt = s.time
    s.unlocked = true
    s.keyOwner = ''
    this.emit(p, 'keys', 15)
  }
  private checkExit(p: Player) {
    const s = this.state
    if (this.roles.get(p.id) !== 'Hosteler' || Math.abs(p.z - exitPoint.z) > 0.84) return
    if (p.x > exitPoint.x - 1.92) this.openGate(p)
    // The escape plane sits just inside the frame, before the level boundary.
    if (s.unlocked && s.time - (s.openedAt ?? 0) >= RULES.gateTime && p.x >= exitPoint.x - 0.48) {
      p.escaped = true
      p.flash = false
      p.vx = p.vz = 0
    }
  }
  transferKey() {
    const s = this.state
    if (!s.keyOwner || s.unlocked) return
    const active = s.players.filter(
      (p) => this.roles.get(p.id) === 'Hosteler' && !p.caught && p.online && !p.escaped,
    )
    if (!active.some((p) => p.id === s.keyOwner) && active.length) s.keyOwner = active[0].id
  }
  summary(id: string): Summary {
    const r = this.results!,
      me = r.players.find((p) => p.id === id)!
    return {
      ends: this.state.ends,
      role: me.role,
      won: me.won,
      result: me.result,
      hides: me.hides,
      found: r.found,
      hidden: r.hidden,
      remaining: r.remaining,
      peak: r.peak,
      early: r.early,
      escaped: r.escaped,
      catches: r.players.filter((p) => p.caught).length,
      saboteurWon: this.assisted > 0,
      reports: me.role === 'Saboteur' ? this.reportCount : 0,
    }
  }
  disconnect(id: string) {
    const p = this.state.players.find((a) => a.id === id)
    if (!p) return
    p.online = false
    if (p.warden) this.guardLeftAt = this.state.time
    this.transferKey()
    const item = this.state.items.find((i) => i.owner === p.id)
    if (item && !this.physics.drop(item, p, false, this.state.time)) this.physics.recover(item)
  }
  // Practice uses simulation time for physics, AI memory, animation and deadlines.
  pause(paused: boolean, wallTime: number) {
    if (!this.brain || !!this.state.paused === paused || this.results) return
    if (!paused) this.pausedDuration = wallTime - this.state.time
    this.state.paused = paused
  }
  tick(wallTime: number) {
    const s = this.state
    if (s.paused) return
    const now = Math.max(s.time, wallTime - this.pausedDuration)
    s.time = now
    if (this.results) return now >= s.ends ? 'destroy' : undefined
    const deadline = this.start + s.duration
    if (now >= deadline + RULES.results) return 'destroy'
    if (
      now >= deadline ||
      s.players.every((p) => this.roles.get(p.id) !== 'Hosteler' || p.caught || p.escaped)
    ) {
      const remaining = s.items
        .filter((i) => i.state !== 'HIDDEN')
        .map((i) => (i.brokenAt !== undefined ? 'Broken glass' : items[i.id].label))
      const hidden = 8 - remaining.length
      const escaped = s.players.filter((p) => p.escaped).length
      this.results = {
        escaped,
        found: s.items.filter((i) => i.foundAt !== undefined).length,
        hidden,
        remaining,
        peak: Math.round(this.peak),
        early: this.early,
        players: s.players.map(({ name, id, caught, escaped: out }) => {
          const role = this.roles.get(id)!
          const won = role === 'Hosteler' ? out : role === 'Warden' ? escaped === 0 : this.assisted > 0
          const result =
            role === 'Hosteler'
              ? out
                ? 'Escaped'
                : caught
                  ? 'Caught'
                  : 'Time ran out'
              : role === 'Warden'
                ? won
                  ? 'Block secured'
                  : 'Escape detected'
                : won
                  ? 'Report confirmed'
                  : 'No assisted catch'
          return { id, name, role, escaped: out, won, result, caught, hides: this.hides.get(id) || 0 }
        }),
      }
      s.phase = 'results'
      s.ends = Math.min(now, deadline) + RULES.results
      return 'results'
    }
    if (now < this.start) return
    s.phase = 'playing'
    s.ends = deadline
    s.inspectionAt = this.start + RULES.inspection
    if (this.guardLeftAt !== undefined) {
      if (s.players.some((p) => p.warden && p.online)) this.guardLeftAt = undefined
      else if (now - this.guardLeftAt >= RULES.reconnect && canSteal(s)) {
        const next = s.players.find(
          (p) => this.roles.get(p.id) === 'Hosteler' && p.online && !p.caught && !p.escaped,
        )
        if (next) {
          s.keyOwner = next.id
          this.emit(next, 'keys', 22)
        }
      }
    }
    s.noise = Math.max(0, s.noise - 3 / 60)
    if (!s.entry && now >= s.inspectionAt) {
      s.entry = true
      this.emit({ x: 0, y: 1, z: 0 }, 'inspection', 20)
    }
    for (const p of s.players) p.blockingDoor = undefined
    for (let i = 0; i < s.doors.length; i++) {
      const diff = this.goals[i] - s.doors[i]
      if (!diff) continue
      const next = s.doors[i] + clamp(diff, -0.033, 0.033) * Math.min(1, 0.45 + Math.abs(diff) * 6)
      const value = Math.abs(diff) < 0.003 ? this.goals[i] : next
      if (this.physics.swing(i, value, s.players)) {
        s.doors[i] = value
        if (!value) this.emit(this.physics.doors[i].translation(), 'close', 9)
      }
    }
    for (const p of s.players) {
      if (!p.online || p.caught || p.escaped) continue
      if (p.id === 'ai' && this.brain && !staggered(p, now)) {
        const previousGoals = this.goals.slice()
        const cmd = this.brain.think(p, s, this.goals)
        if (cmd)
          this.goals.forEach((goal, i) => {
            if (Math.abs(goal) > Math.abs(previousGoals[i]) && Math.abs(s.doors[i]) < Math.abs(goal))
              this.emit(this.physics.doors[i].translation(), 'door', 8)
          })
        if (cmd) this.inputs.set(p.id, cmd)
        if (this.brain.mode === 'Catch') this.act(p.id, 'use')
      }
      const input = staggered(p, now)
        ? { ...idle, seq: this.inputs.get(p.id)!.seq, yaw: p.yaw, pitch: p.pitch, crouch: p.crouch }
        : this.inputs.get(p.id)!
      if (p.id !== 'ai' && now - (this.lastInput.get(p.id) ?? 0) > 380) {
        input.forward = 0
        input.right = 0
        input.sprint = false
      }
      const held = s.items.find((i) => i.owner === p.id)
      const walk = this.physics.move(p, input, held ? items[held.id].mass : 0, p.warden && !s.entry, now)
      if (s.unlocked || s.keyOwner === p.id) this.checkExit(p)
      const stride = (this.steps.get(p.id) || 0) + walk
      const length = p.crouch ? 0.47 : input.sprint ? 0.94 : 0.77
      const step = stride >= length
      this.steps.set(p.id, stride % length)
      p.gait = ((p.gait ?? 0) + walk / (length * 2)) % 1
      if (step) {
        if (p.warden) this.emit(p, 'boot', 12)
        else this.noise(p, p.crouch ? 0.2 : input.sprint ? 4 : 1.5, 'step')
      }
    }
    this.physics.step(s.items, now, (i, volume) =>
      this.noise(i, volume, i.brokenAt !== undefined ? 'shatter' : items[i.id].sound),
    )
  }
  dispose() {
    this.physics.dispose()
    this.results = undefined
    this.brain = undefined
    this.state.players.length = 0
    this.state.items.length = 0
    this.state.keyOwner = ''
    this.notify = () => {}
    this.sound = () => {}
    this.reported.clear()
    for (const map of [this.roles, this.steps, this.actions, this.hides, this.inputs, this.lastInput])
      map.clear()
  }
}

import {
  clamp,
  difficulties,
  distance,
  eye,
  idle,
  look,
  type Difficulty,
  type Player,
  type Point,
  type State,
} from '../../shared/game'
import { solids, visible, horizontalDistance, wing, locationOf } from '../../shared/scene'

type Mode =
  | 'Patrol'
  | 'Listen'
  | 'Investigate'
  | 'Approach door'
  | 'Peek'
  | 'Give way'
  | 'Enter room'
  | 'Search'
  | 'Chase'
  | 'Inspect'
  | 'Catch'
const route = [
  [5, 1.6],
  [-4, 1.45],
  [0.2, 1.5],
]
const search = [
  [1.8, -2.7],
  [0.1, -4.6],
  [-1.91, -3.1],
  [-2.1, -5.3],
  [1.65, -4.9],
  [0, -1.95],
]
export class Brain {
  mode: Mode = 'Patrol'
  index = 0
  level: number
  heard?: Point
  memory?: Point
  lastSeen = 0
  lastHeard = 0
  peekUntil = 0
  inspectUntil = 0
  private next = 0
  private giveWay = 0
  // Once a student takes the handle the AI cannot reclaim it before inspection.
  releaseDoor(warden: Player) {
    this.giveWay = warden.x < 0 ? -1 : 1
    this.next = 0
    this.peekUntil = 0
    if (warden.action === 'Peek_through_door') {
      warden.action = ''
      warden.targetId = undefined
    }
  }
  constructor(d: Difficulty) {
    this.level = difficulties.indexOf(d)
  }
  listen(pos: Point, strength: number, time: number) {
    if (strength > 5 - this.level * 1.35) {
      this.heard = { ...pos }
      this.lastHeard = time
    }
  }
  think(p: Player, s: State, goals: number[]) {
    if (s.time < this.next) return
    this.next = s.time + 140 - this.level * 27
    const cmd = { ...idle, yaw: p.yaw, pitch: p.pitch },
      boxes = solids(s.doors)
    const other = s.players.find((q) => !q.warden && !q.caught && !q.escaped && q.online)
    const view = look(p)
    const seen =
      other &&
      visible(eye(p), eye(other), boxes) &&
      (view.x * (other.x - p.x) + view.z * (other.z - p.z) > distance(other, p) * (0.61 - 0.1 * this.level) ||
        (other.flash && distance(other, p) < 5) ||
        distance(other, p) < 1)
    if (seen) {
      this.memory = { x: other.x, y: eye(other).y - 0.24, z: other.z }
      this.lastSeen = s.time
    }
    if (s.time - this.lastSeen > 1700 + 500 * this.level) this.memory = undefined
    if (s.time - this.lastHeard > 5200) this.heard = undefined
    let goal: Point = { x: 0, y: 1.25, z: 0 }
    const set = (mode: Mode, x: number, z: number, y = 1.27) => {
      this.mode = mode
      goal = { x, y, z }
    }
    const clue = this.memory ?? this.heard
    const inWing = wing.findIndex((r) => locationOf(p) === 'Room ' + r.number)
    const atWing = clue ? wing.findIndex((r) => locationOf(clue) === 'Room ' + r.number) : -1
    if (!s.entry) {
      const near = Math.hypot(p.x - 0.44, p.z - 0.63) < 0.5
      if (this.giveWay) {
        // Back out diagonally while watching the opening. Keep the centre clear
        // even if the player closes the door again or makes more noise.
        const dx = this.giveWay * 1.55 - p.x,
          dz = 1.5 - p.z
        const yaw = Math.atan2(p.x - (other?.x ?? 0), p.z - (other?.z ?? -1))
        cmd.yaw += clamp(Math.atan2(Math.sin(yaw - p.yaw), Math.cos(yaw - p.yaw)), -0.38, 0.38)
        const speed = 0.86 / Math.max(0.42, Math.hypot(dx, dz))
        this.mode = 'Give way'
        cmd.right = (Math.cos(cmd.yaw) * dx - Math.sin(cmd.yaw) * dz) * speed
        cmd.forward = (-Math.sin(cmd.yaw) * dx - Math.cos(cmd.yaw) * dz) * speed
        cmd.pitch = -0.08
        return cmd
      }
      if (this.heard || s.ends - s.time < 57000) {
        if (near) {
          if (!this.peekUntil) this.peekUntil = s.time + 3600
          if (goals[0] < 0.4) goals[0] = s.time < this.peekUntil ? 0.135 : 0
          set(goals[0] === 0.135 ? 'Peek' : 'Listen', this.heard?.x ?? 0, this.heard?.z ?? -3)
        } else set(this.heard ? 'Investigate' : 'Approach door', 0.44, 0.63)
      } else {
        const [x, z] = route[this.index % route.length]
        set('Patrol', x, z)
        if (distance(p, { x, y: 0, z }) < 0.48) this.index++
      }
    } else if (
      seen &&
      this.memory &&
      distance(p, other) < 1.5 &&
      (s.keyOwner || s.unlocked || s.items.some((i) => i.owner === other.id))
    ) {
      set('Catch', this.memory.x, this.memory.z, this.memory.y)
    } else if (inWing >= 0 && atWing !== inWing) {
      const x = wing[inWing].x
      if (p.z < 4.8) goals[inWing + 5] = 1
      if (Math.abs(p.x - x) > 0.22) set('Approach door', x, Math.max(p.z, 4.45))
      else set('Search', x, 1.5)
    } else if (clue && clue.z > 0.1) {
      if (p.z < 0.15) {
        if (p.z > -1.9) goals[0] = 1
        if (Math.abs(p.x) > 0.24) set('Approach door', 0.08, -1.8)
        else set('Investigate', 0.08, 1.5)
      } else if (atWing >= 0) {
        const x = wing[atWing].x
        if (Math.hypot(p.x - x, p.z - 3) < 1.95) goals[atWing + 5] = 1
        if (p.z < 3 && Math.abs(p.x - x) > 0.22) set('Approach door', x, 1.6)
        else set('Chase', x, Math.max(4, clamp(clue.z, 3.9, 7.45)), clue.y)
      } else set('Chase', clue.x, clue.z, clue.y)
    } else if (p.z > -0.8) {
      if (Math.hypot(p.x, p.z) < 1.65) goals[0] = 1
      if (Math.abs(p.x) > 0.38 && p.z > 0.1) set('Approach door', 0.14, 0.81)
      else set('Enter room', 0.16, -1.72)
    } else if (this.memory) {
      const near = distance(p, { ...this.memory, y: 0 }) < 1.45
      set(
        near && seen
          ? s.keyOwner || s.unlocked || s.items.some((i) => i.state === 'HELD')
            ? 'Catch'
            : 'Inspect'
          : 'Chase',
        this.memory.x,
        this.memory.z,
        this.memory.y,
      )
    } else if (this.heard) {
      set('Inspect', clamp(this.heard.x, -2.18, 2.18), clamp(this.heard.z, -4.68, -0.95))
      if (Math.hypot(goal.x - p.x, goal.z - p.z) < 0.75) this.heard = undefined
    } else {
      const [x, z] = search[this.index % search.length]
      set('Search', x, z)
      if (Math.hypot(p.x - x, p.z - z) < 0.5) {
        if (Math.abs(x) > 1.6 && z > -4) {
          if (!this.inspectUntil) this.inspectUntil = s.time + 1850
          if (s.time < this.inspectUntil) {
            set('Inspect', Math.sign(x) * 3.39, -2.8, 0.16)
            cmd.crouch = true
          } else {
            this.inspectUntil = 0
            this.index++
          }
        } else this.index++
      }
    }
    let x = goal.x - p.x,
      z = goal.z - p.z
    // Route around occupied furniture corners when the direct walking segment is blocked.
    const clear = (a: Point, b: Point) => {
      const n = Math.ceil(Math.hypot(a.x - b.x, a.z - b.z) / 0.18)
      for (let j = 1; j <= n; j++)
        if (
          boxes.some(
            (k) =>
              k.y + k.h / 2 > 0.11 &&
              k.y - k.h / 2 < 1.78 &&
              horizontalDistance(
                { x: a.x + ((b.x - a.x) * j) / n, y: 0, z: a.z + ((b.z - a.z) * j) / n },
                k,
              ) < 0.307,
          )
        )
          return false
      return true
    }
    if (!cmd.crouch && p.z < -0.85 && this.mode !== 'Catch' && !clear(p, goal)) {
      const via = search
        .map(([x, z]) => ({ x, z, y: 0 }))
        .filter((a) => clear(p, a) && clear(a, goal))
        .sort((a, b) => distance(a, p) + distance(a, goal) - distance(b, p) - distance(b, goal))[0]
      if (via) {
        x = via.x - p.x
        z = via.z - p.z
      }
    }
    const angle = Math.atan2(-x, -z) - p.yaw
    const turn = Math.atan2(Math.sin(angle), Math.cos(angle))
    cmd.yaw += clamp(turn, -0.4, 0.4)
    if (this.mode === 'Peek') {
      if (p.action !== 'Peek_through_door') p.actionAt = s.time
      p.action = 'Peek_through_door'
      p.targetId = 0
    } else if (p.action === 'Peek_through_door') {
      p.action = ''
      p.targetId = undefined
    }
    cmd.pitch = clamp(Math.atan2(goal.y - 1.62, Math.hypot(x, z)), -0.85, 0.7)
    if (
      !cmd.crouch &&
      Math.abs(turn) < 0.9 &&
      !['Listen', 'Peek', 'Catch'].includes(this.mode) &&
      Math.hypot(x, z) > (this.mode === 'Inspect' ? 1.03 : 0.28)
    ) {
      cmd.forward =
        this.mode === 'Patrol'
          ? 0.48
          : this.mode === 'Chase'
            ? 0.82 + this.level * 0.06
            : 0.58 + 0.105 * this.level
      cmd.sprint = this.level >= 2 && this.mode === 'Chase'
    }
    return cmd
  }
}

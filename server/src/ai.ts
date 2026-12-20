import {
  clamp,
  canSteal,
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
import { solids, visible, wing, locationOf } from '../../shared/scene'

import { waypoint } from './navigation'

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
  private aside?: Point
  private asideUntil = 0
  private resumePursuit = 0
  private lastProgress = 0
  private anchor?: Point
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
    const open = (i: number) => {
      goals[i] = s.doors[i] < 0 || goals[i] < 0 ? -1 : 1
    }
    const showdown = canSteal(s)
    const evidence = !!(
      s.entry &&
      other &&
      (s.keyOwner || s.unlocked || s.items.some((i) => i.owner === other.id))
    )
    const gap = other ? Math.hypot(p.x - other.x, p.z - other.z) : Infinity
    const inWing = wing.findIndex((r) => locationOf(p) === 'Room ' + r.number)
    // Don't pin an empty-handed student against a bed or across a threshold.
    // Commit to a side for a moment to avoid oscillating as the player passes.
    if (evidence || showdown) this.aside = undefined
    else if (other && seen && gap < 1.1 && (!this.aside || s.time >= this.asideUntil)) {
      const side = p.x < other.x ? -1 : 1
      this.aside =
        !s.entry || (p.z >= 0.1 && p.z < 3.04)
          ? { x: clamp(p.x + side * 1.7, -6.4, 6.4), y: 1.3, z: p.z < 1.5 ? 2.05 : 0.96 }
          : inWing >= 0
            ? {
                x: wing[inWing].x - wing[inWing].side * 0.42,
                y: 1.3,
                z: p.z < other.z && p.z > 4.6 ? 4.4 : 6.8,
              }
            : { x: clamp(p.x + side * 1.3, -2, 2), y: 1.3, z: p.z > -3.3 ? -3.5 : -1.95 }
      this.asideUntil = s.time + 1700
      this.resumePursuit = s.time + 4900
      this.heard = undefined
    }
    const resting = !evidence && !showdown && s.time < this.resumePursuit
    const clue = showdown && other ? eye(other) : resting ? this.heard : (this.memory ?? this.heard)
    const atWing = clue ? wing.findIndex((r) => locationOf(clue) === 'Room ' + r.number) : -1
    const near = Math.hypot(p.x - 0.44, p.z - 0.63) < 0.5
    if (this.aside && s.time < this.asideUntil) set('Give way', this.aside.x, this.aside.z)
    else if (!s.entry && this.giveWay) {
      set('Give way', (s.doors[0] < 0 && p.x > -0.76 ? 1 : this.giveWay) * 1.55, 1.5)
    } else if (!s.entry) {
      if (this.heard || s.inspectionAt - s.time < 12000) {
        if (near) {
          if (!this.peekUntil) this.peekUntil = s.time + 3600
          if (Math.abs(goals[0]) < 0.4) goals[0] = s.time < this.peekUntil ? 0.135 : 0
          set(goals[0] === 0.135 ? 'Peek' : 'Listen', this.heard?.x ?? 0, this.heard?.z ?? -3)
        } else set(this.heard ? 'Investigate' : 'Approach door', 0.44, 0.63)
      } else {
        const [x, z] = route[this.index % route.length]
        set('Patrol', x, z)
        if (distance(p, { x, y: 0, z }) < 0.48) this.index++
      }
    } else if (seen && this.memory && !showdown && gap < 1.5 && evidence) {
      set('Catch', this.memory.x, this.memory.z, this.memory.y)
    } else if (showdown && seen && other && gap < 1.22) {
      // Stay within shove range without walking into the player.
      set('Inspect', other.x, other.z, eye(other).y - 0.24)
    } else if (inWing >= 0 && atWing !== inWing) {
      const x = wing[inWing].x
      if (Math.hypot(p.x - x, p.z - 3) < 2.15) open(inWing + 5)
      // Back clear of the swept arc before opening. The bed extends
      // across the doorway centreline, so wait in the aisle beside it.
      if (p.x > x + 0.56 && p.z < 4.45) set('Approach door', p.x, 4.63)
      else if (Math.abs(s.doors[inWing + 5]) < 0.96) set('Approach door', x - wing[inWing].side * 0.36, 4.65)
      else set('Search', x - 0.06, 1.65)
    } else if (clue && clue.z > 0.1) {
      if (p.z < 0.1) {
        if (Math.hypot(p.x, p.z) < 2.4) open(0)
        if (Math.abs(s.doors[0]) < 0.96) set('Approach door', 0.08, -2)
        else set('Investigate', 0.08, 1.5)
      } else if (atWing >= 0 && inWing !== atWing) {
        const x = wing[atWing].x
        if (Math.hypot(p.x - x, p.z - 3) < 1.95) open(atWing + 5)
        if (Math.abs(s.doors[atWing + 5]) < 0.96) set('Approach door', x - 0.06, 2.24)
        else set('Chase', x - 0.06, 4.25, clue.y)
      } else set('Chase', clue.x, clue.z, clue.y)
    } else if (p.z > -0.8) {
      if (Math.hypot(p.x, p.z) < 1.65) open(0)
      if (Math.abs(s.doors[0]) < 0.96) set('Approach door', 0.12, p.z < 0.1 ? -2 : 0.74)
      else set('Enter room', 0.12, -1.72)
    } else if (this.memory && !resting) {
      set('Chase', this.memory.x, this.memory.z, this.memory.y)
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
    const yielding = this.mode === 'Give way'
    const walking = !cmd.crouch && !['Listen', 'Peek', 'Catch', 'Inspect'].includes(this.mode)
    const via =
      walking && (s.entry || s.doors.some((v) => v < 0))
        ? waypoint(p, goal, boxes, resting ? other : undefined)
        : goal
    const x = via.x - p.x,
      z = via.z - p.z
    const focus = yielding && other ? other : via
    const angle = Math.atan2(p.x - focus.x, p.z - focus.z) - p.yaw
    const turn = Math.atan2(Math.sin(angle), Math.cos(angle))
    cmd.yaw += clamp(turn, -0.4, 0.4)
    // An unreachable search point (for example behind an open locker)
    // must not consume the entire round.
    if (!walking || !this.anchor || Math.hypot(p.x - this.anchor.x, p.z - this.anchor.z) > 0.28) {
      this.anchor = { x: p.x, z: p.z, y: 0 }
      this.lastProgress = s.time
    } else if (s.time - this.lastProgress > 1600 && this.mode === 'Search') {
      this.index++
      this.lastProgress = s.time
    }
    if (this.mode === 'Peek') {
      if (p.action !== 'Peek_through_door') p.actionAt = s.time
      p.action = 'Peek_through_door'
      p.targetId = 0
    } else if (p.action === 'Peek_through_door') {
      p.action = ''
      p.targetId = undefined
    }
    cmd.pitch = clamp(Math.atan2(goal.y - 1.62, Math.hypot(x, z)), -0.85, 0.7)
    const range = Math.hypot(x, z)
    if (yielding) cmd.pitch = -0.08
    if (
      !cmd.crouch &&
      !['Listen', 'Peek', 'Catch'].includes(this.mode) &&
      range > (this.mode === 'Inspect' ? 1.23 : 0.1) &&
      !(showdown && seen && gap < 1.22)
    ) {
      const speed =
        this.mode === 'Patrol'
          ? 0.48
          : this.mode === 'Chase'
            ? 0.82 + this.level * 0.06
            : 0.58 + 0.105 * this.level
      cmd.sprint = this.level >= 2 && this.mode === 'Chase' && range > 1.4
      // Walk along the planned segment while turning. Forward-only steering
      // pushed the shoulder into the hinge before the turn was complete.
      const scale = speed / Math.max(0.42, range)
      cmd.right = (Math.cos(cmd.yaw) * x - Math.sin(cmd.yaw) * z) * scale
      cmd.forward = (-Math.sin(cmd.yaw) * x - Math.cos(cmd.yaw) * z) * scale
    }
    return cmd
  }
}

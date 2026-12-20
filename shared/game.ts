export const RULES = {
  reveal: 5000,
  duration: 90000,
  inspection: 45000,
  results: 3200,
  hz: 60,
  snapshots: 30,
  maxPlayers: 6,
  minPlayers: 5,
  reconnect: 15000,
}
export const difficulties = ['Easy', 'Normal', 'Hard', 'Nightmare'] as const
export type Difficulty = (typeof difficulties)[number]
export type Role = 'Warden' | 'Hosteler' | 'Saboteur'
export type Phase = 'lobby' | 'reveal' | 'playing' | 'results'
export type Point = { x: number; y: number; z: number }
export type Pose = Point & { yaw: number; pitch: number; crouch: boolean }
export type Input = {
  seq: number
  forward: number
  right: number
  yaw: number
  pitch: number
  crouch: boolean
  sprint: boolean
}
export const idle: Input = { seq: 0, forward: 0, right: 0, yaw: 0, pitch: 0, crouch: false, sprint: false }
export type Player = Pose & {
  id: string
  name: string
  warden: boolean
  skin: number
  vx: number
  vz: number
  stamina: number
  flash: boolean
  escaped: boolean
  caught: boolean
  online: boolean
  ack: number
  action: string
  actionAt: number
  targetId?: number
  gait?: number
}
export type Item = Point & {
  id: number
  rot: [number, number, number, number]
  brokenAt?: number
  state: 'EXPOSED' | 'HELD' | 'HIDDEN'
  owner: string
  spot: string
}
export type State = {
  practice?: boolean
  paused?: boolean
  time: number
  ends: number
  phase: Phase
  players: Player[]
  items: Item[]
  doors: number[]
  light: boolean
  noise: number
  keyOwner: string
  unlocked: boolean
  entry: boolean
}
export type Lobby = {
  code: string
  host: string
  players: { id: string; name: string; ready: boolean; online: boolean }[]
  link: string
  practice: boolean
  capacity: number
  thirdPerson: boolean
}
export type Results = {
  escaped: number
  peak: number
  hidden: number
  remaining: string[]
  players: {
    id: string
    name: string
    role: Role
    caught: boolean
    escaped: boolean
    hides: number
    result: string
    won: boolean
  }[]
  early: boolean
}
export type Summary = Pick<Results, 'peak' | 'hidden' | 'escaped' | 'early' | 'remaining'> & {
  role: Role
  won: boolean
  result: string
  hides: number
  ends: number
  catches: number
  reports: number
}
export type Sound = { source: Point; kind: string; strength: number }
export const objectives: Record<Role, string> = {
  Hosteler:
    'Search five rooms. Hide all eight items together. The last Hosteler to hide one gets the exit key. Each of you must escape before time runs out.',
  Saboteur:
    'Blend in. Aim at a Hosteler and interact to report their location privately. You win if the Warden catches someone you reported.',
  Warden:
    'Patrol the hall. Catch carriers and reported Hostelers after 45 seconds or a noise alert. Once the key appears, catch any Hosteler. Stop every escape to win.',
}
export type Report = { name: string; location: string; until: number }
export const clamp = (x: number, min: number, max: number) => Math.max(min, Math.min(x, max))
export const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z)
export const eye = (p: Pose): Point => ({ x: p.x, y: p.y + (p.crouch ? 1.02 : 1.62), z: p.z })
export const look = (p: Pose) => ({
  x: -Math.sin(p.yaw) * Math.cos(p.pitch),
  y: Math.sin(p.pitch),
  z: -Math.cos(p.yaw) * Math.cos(p.pitch),
})
export const advance = (p: Point, d: Point, t: number) => ({
  x: p.x + d.x * t,
  y: p.y + d.y * t,
  z: p.z + d.z * t,
})
export function velocity(p: Player, i: Input, weight: number, dt: number) {
  const sprint = i.sprint && !p.crouch && p.stamina > 0 && !!(i.forward || i.right)
  const speed =
    ((p.crouch ? 1.08 : sprint ? 4.05 : 2.25) * (1 - weight * 0.16)) /
    Math.max(1, Math.hypot(i.forward, i.right))
  const c = Math.cos(i.yaw),
    s = Math.sin(i.yaw),
    blend = 1 - Math.exp(-dt * 15)
  return {
    vx: p.vx + ((c * i.right - s * i.forward) * speed - p.vx) * blend,
    vz: p.vz + ((-s * i.right - c * i.forward) * speed - p.vz) * blend,
    stamina: clamp(p.stamina + dt * (sprint ? -24 : i.sprint ? 0 : 13), 0, 100),
  }
}

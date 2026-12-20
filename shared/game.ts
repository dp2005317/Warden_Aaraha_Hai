export const RULES = {
  reveal: 5000,
  duration: 90000,
  findBonus: 10000,
  stagger: 2200,
  gateTime: 310,
  inspection: 45000,
  results: 3200,
  hz: 60,
  snapshots: 30,
  maxPlayers: 6,
  minPlayers: 5,
  reconnect: 15000,
}
export const difficulties = ['Easy', 'Normal', 'Hard', 'Very Hard'] as const
export type Difficulty = (typeof difficulties)[number]
export const roundTimes: Record<Difficulty, number> = {
  Easy: 300000,
  Normal: 180000,
  Hard: RULES.duration,
  'Very Hard': 60000,
}
export function clockLabel(ms: number) {
  const seconds = Math.max(0, Math.ceil(ms / 1000))
  return Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0')
}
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
  blockingDoor?: number
}
export type Item = Point & {
  id: number
  rot: [number, number, number, number]
  state: 'EXPOSED' | 'HELD' | 'HIDDEN'
  owner: string
  spot: string
  foundAt?: number
  brokenAt?: number
}
export type State = {
  practice?: boolean
  paused?: boolean
  duration: number
  inspectionAt: number
  time: number
  ends: number
  phase: Phase
  players: Player[]
  items: Item[]
  doors: number[]
  light: boolean
  noise: number
  keyOwner: string
  openedAt?: number
  unlocked: boolean
  entry: boolean
}
export type Lobby = {
  code: string
  host: string
  players: { id: string; name: string; ready: boolean; online: boolean }[]
  link: string
  practice: boolean
  difficulty: Difficulty
  capacity: number
  thirdPerson: boolean
}
export type Results = {
  escaped: number
  peak: number
  found: number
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
export type Summary = Pick<Results, 'peak' | 'found' | 'hidden' | 'escaped' | 'early' | 'remaining'> & {
  role: Role
  won: boolean
  result: string
  hides: number
  ends: number
  catches: number
  reports: number
  saboteurWon: boolean
}
export type Sound = { source: Point; kind: string; strength: number }
export const objectives: Record<Role, string> = {
  Hosteler:
    'Find eight items as a team. Each new pickup adds 10 seconds. Hide items to avoid getting caught. Push the Warden for his key, then run to the exit past 210.',
  Saboteur:
    'Blend in. Aim at a Hosteler and interact to report their location privately. You win if the Warden catches someone you reported.',
  Warden:
    'Patrol the hall. Catch carriers and reported Hostelers after 45 seconds or a noise alert. Guard your key after eight finds. Once it’s stolen, catch any Hosteler. Stop every escape to win.',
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
export const canSteal = (s: State) =>
  !s.keyOwner && !s.unlocked && s.items.length > 0 && s.items.every((item) => item.foundAt !== undefined)
export const staggered = (p: Player, now: number) =>
  p.warden && p.action === 'Stagger' && now - p.actionAt < RULES.stagger

export function velocity(p: Player, i: Input, weight: number, dt: number, now: number) {
  if (staggered(p, now)) {
    // Both Rapier and local prediction sweep the impulse against walls and players.
    const drag = Math.exp(-5.8 * dt)
    return { vx: p.vx * drag, vz: p.vz * drag, stamina: p.stamina }
  }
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

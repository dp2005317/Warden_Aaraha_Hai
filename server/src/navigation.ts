import { clamp, type Point } from '../../shared/game'
import { fixed, horizontalDistance, type Box } from '../../shared/scene'

// One static clearance map for the hostel. Only stamp the live doors and
// yielding space into scratch storage when the practice AI makes a decision.
const scale = 12,
  width = 175,
  rows = 199,
  size = width * rows
const X = (i: number) => (i % width) / scale - 7.25
const Z = (i: number) => Math.floor(i / width) / scale - 7
const col = (x: number) => clamp(Math.round((x + 7.25) * scale), 0, width - 1)
const row = (z: number) => clamp(Math.round((z + 7) * scale), 0, rows - 1)
const cell = (x: number, z: number) => row(z) * width + col(x)
const walls = new Uint8Array(size)
function stamp(map: Uint8Array, b: Box) {
  if (b.y + b.h / 2 <= 0.11 || b.y - b.h / 2 >= 1.78) return
  const r = Math.hypot(b.w, b.d) / 2 + 0.32
  for (let z = row(b.z - r); z <= row(b.z + r); z++)
    for (let x = col(b.x - r); x <= col(b.x + r); x++) {
      const i = z * width + x
      if (horizontalDistance({ x: X(i), z: Z(i), y: 0 }, b) < 0.32) map[i] = 1
    }
}
for (const box of fixed) stamp(walls, box)
for (let i = 0; i < size; i++) if (Math.abs(X(i)) > 7.1 || Z(i) < -6.9 || Z(i) > 9.21) walls[i] = 1
const blocked = new Uint8Array(size),
  queue = new Int32Array(size),
  parent = new Int32Array(size)
const offsets = [1, -1, width, -width, width + 1, width - 1, 1 - width, -1 - width]

// Synchronous search. Rapier still resolves every step, including near the
// edge of a cell. Never jump to a waypoint or cut a diagonal across a jamb.
export function waypoint(from: Point, goal: Point, boxes: Box[], avoid?: Point) {
  blocked.set(walls)
  for (let i = fixed.length; i < boxes.length; i++) stamp(blocked, boxes[i])
  if (avoid) {
    const radius = Math.min(0.88, Math.hypot(from.x - avoid.x, from.z - avoid.z) - 0.09)
    for (let z = row(avoid.z - 1); z <= row(avoid.z + 1); z++)
      for (let x = col(avoid.x - 1); x <= col(avoid.x + 1); x++) {
        const i = z * width + x
        if (Math.hypot(X(i) - avoid.x, Z(i) - avoid.z) < radius) blocked[i] = 1
      }
  }
  const start = cell(from.x, from.z),
    end = cell(goal.x, goal.z)
  blocked[start] = 0
  const clear = (x: number, z: number) => {
    const n = Math.ceil(Math.hypot(x - from.x, z - from.z) * scale * 3)
    for (let j = 1; j <= n; j++)
      if (blocked[cell(from.x + ((x - from.x) * j) / n, from.z + ((z - from.z) * j) / n)]) return false
    return true
  }
  if (clear(goal.x, goal.z)) return goal
  parent.fill(-1)
  parent[start] = start
  queue[0] = start
  let length = 1,
    best = start,
    nearest = Infinity
  for (let j = 0; j < length; j++) {
    const i = queue[j]
    const delta = (X(i) - goal.x) ** 2 + (Z(i) - goal.z) ** 2
    if (delta < nearest) {
      best = i
      nearest = delta
    }
    if (i === end) break
    for (const d of offsets) {
      const next = i + d
      if (parent[next] !== -1 || blocked[next]) continue
      if (Math.abs(d) > 1 && Math.abs(d) !== width) {
        const dz = Math.sign(d) * width
        if (blocked[i + dz] || blocked[next - dz]) continue
      }
      parent[next] = i
      queue[length++] = next
    }
  }
  while (parent[best] !== start && !clear(X(best), Z(best))) best = parent[best]
  return { x: X(best), z: Z(best), y: goal.y }
}

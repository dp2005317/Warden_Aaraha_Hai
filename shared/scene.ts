import bounds from './bounds.json'
import {
  advance,
  canSteal,
  staggered,
  clamp,
  distance,
  eye,
  look,
  type Point,
  type Player,
  type Role,
  type State,
} from './game'
export type Box = {
  name: string
  x: number
  y: number
  z: number
  w: number
  h: number
  d: number
  a: number
}
const definitions: [string, string, number, number, number, string][] = [
  ['electric_kettle', 'Electric kettle', 0.9, 0.43, 0.12, 'metal'],
  ['bluetooth_speaker', 'Bluetooth speaker', 0.6, 0.58, 0.13, 'plastic'],
  ['pizza_box', 'Pizza box', 0.25, 0.86, 0.04, 'card'],
  ['energy_drink', 'Energy drink', 0.35, 0.36, 0.28, 'can'],
  ['cigarette_packet', 'Cigarette pack', 0.04, 0.67, 0.06, 'card'],
  ['amber_bottle', 'Alcohol bottle', 0.65, 0.36, 0.19, 'glass'],
  ['charging_wires', 'Tangled charger', 0.18, 0.78, 0.05, 'plastic'],
  ['tablet_pouch', 'Tablet pouch', 0.035, 0.65, 0.04, 'foil'],
]
export const items = definitions.map(([node, label, mass, friction, bounce, sound]) => {
  const { w, h, d } = bounds.find((b) => b.parent === node)!
  return { node, label, mass, friction, bounce, sound, w, h, d }
})
export const spawns = [
  [0.87, -0.94, 0.15],
  // Start in the aisle, outside both the bed and the door's swept arc.
  [-4.47, 4.56, Math.PI],
  [2.19, 4.56, Math.PI],
  [-2.19, 4.56, Math.PI],
  [1.4, -4.48, 0.54],
  [-3.5, 1.55, -1.25],
]
// Coordinates are in metres in Three's Y-up frame. Keep large items clear of the lamp and stacks of books.
export const pads = [
  [-0.44, 0.834, -6.12],
  [0.99, 0.834, -6.28],
  [0.25, 0.844, -6.08],
  [-2.95, 0.633, -2.62],
  [2.99, 0.633, -2.74],
  [-2.29, 0, -3.56],
  [2.22, 0, -1.96],
  [1.41, 0, -4.11],
]
// The four corridor doorways use the actual frame centers from the Block C export.
export const wing = [-4.77, -1.89, 1.89, 4.77].map((x, i) => ({
  x,
  number: 204 + 2 * i,
  side: i % 2 === 0 ? -1 : 1,
  bed: x + (i % 2 === 0 ? -0.82 : 0.82),
  bin: x + (i % 2 === 0 ? 0.94 : -0.94),
}))
export const exitPoint = { x: 7.23, y: 1.3, z: 1.575 }
export function wingIndex(x: number) {
  return x < -3.33 ? 0 : x < 0 ? 1 : x < 3.33 ? 2 : 3
}
export function locationOf(p: Point) {
  if (p.z < 0.1) return 'Room 207'
  if (p.z < 3.04) return 'Corridor'
  return 'Room ' + wing[wingIndex(p.x)].number
}
export const escapePads = [...pads.slice(0, 4), ...wing.map((r) => [r.bed, 0.633, 5.85])]
export const extension: Box[] = []
function wall(x: number, z: number, w: number, d: number, y = 1.7, h = 3.4, name = 'Wall') {
  extension.push({ name, x, y, z, w, d, h, a: 0 })
}
let edge = -7.4
for (const r of wing) {
  const gap = 0.5665
  wall((edge + r.x - gap) / 2, 3.05, r.x - gap - edge, 0.2)
  wall(r.x, 3.05, gap * 2, 0.2, 3.15, 0.5)
  edge = r.x + gap
}
wall((edge + 7.4) / 2, 3.05, 7.4 - edge, 0.2)
for (const x of [-7.43, -3.33, 0, 3.33, 7.43]) wall(x, 6.35, 0.14, 6.4)
wall(0, 9.6, 15, 0.16)
wall(0, 6.24, 14.8, 6.58, -0.071, 0.14, 'floor wing')
wall(0, 6.24, 14.8, 6.58, 3.48, 0.16, 'Ceiling')
export const fixed: Box[] = bounds.filter(
  (b) =>
    b.name !== 'Opposite rooms' &&
    !b.trigger &&
    !items.some((i) => i.node === b.parent) &&
    !/^Leaf|^Door_207/.test(b.name),
)
fixed.push({ name: 'Threshold', x: 0, y: -0.071, z: 0.1, w: 1.52, h: 0.14, d: 0.2, a: 0 })
for (const s of [-1, 1]) {
  fixed.push({
    name: 'Books',
    x: s < 0 ? -0.887 : 0.41,
    y: 0.935,
    z: s < 0 ? -6.192 : -6.515,
    w: 0.31,
    h: 0.202,
    d: 0.38,
    a: 0,
  })
  fixed.push(
    { name: 'Pillow', x: s * 3.39, y: 0.697, z: -1.96, w: 0.89, h: 0.196, d: 0.49, a: 0 },
    { name: 'Blanket', x: s * 3.39, y: 0.72, z: -3.53, w: 1.015, h: 0.174, d: 0.652, a: 0 },
  )
}
fixed.push({ name: 'Desk lamp', x: -0.995, y: 1.075, z: -6.67, w: 0.22, h: 0.48, d: 0.24, a: 0 })
for (const b of fixed)
  if (b.name.startsWith('Bed')) {
    b.h = 0.248
    b.y = 0.509
  }
// The exit button is in front of the barred end wall.
fixed.push({ name: 'Exit frame', x: 7.31, y: 1.45, z: exitPoint.z, w: 0.1, h: 2.9, d: 1.86, a: 0 })
fixed.push(...extension)
const clutter = fixed.filter((b) => b.name === 'Books' || b.name === 'Desk lamp')
for (const r of wing) {
  fixed.push({
    name: 'Chair',
    x: r.x - 0.46 * r.side,
    y: 0.446,
    z: 7.75,
    w: 0.48,
    h: 0.89,
    d: 0.49,
    a: 0.29 * r.side + Math.PI,
  })
  for (const b of bounds) {
    if (b.trigger) continue
    if (b.parent === 'Cot_West') fixed.push({ ...b, x: b.x + 3.39 + r.bed, z: b.z + 2.79 + 5.85 })
    if (b.parent === 'Study_table') fixed.push({ ...b, x: b.x + r.x, z: b.z + 6.385 + 8.78 })
    if (b.parent === 'Waste_bin') fixed.push({ ...b, x: b.x - 1.64 + r.bin, z: b.z + 5.843 + 7.57 })
  }
  for (const b of clutter) fixed.push({ ...b, x: b.x + r.x, z: b.z + 15.165 })
  fixed.push(
    { name: 'Pillow', x: r.bed, y: 0.697, z: 5.02, w: 0.89, h: 0.196, d: 0.49, a: 0 },
    { name: 'Blanket', x: r.bed, y: 0.72, z: 6.594, w: 1.015, h: 0.174, d: 0.652, a: 0 },
  )
}
export const hingeNames = [
  'Door207_Hinge',
  'West_L_locker',
  'West_R_locker',
  'East_L_locker',
  'East_R_locker',
  ...wing.map((r) => 'Fixed_leaf_' + r.number),
]
// Signed travel keeps the physics, camera, hand and mesh on one pivot.
// Positive opens into the room, negative opens into the corridor.
export function hinge(index: number, open: number): Box {
  if (index >= 5) {
    const a = open * 1.55
    return {
      name: hingeNames[index],
      a,
      x: wing[index - 5].x + 0.5665 - 0.5665 * Math.cos(a) - 0.034 * Math.sin(a),
      z: 2.987 + 0.5665 * Math.sin(a) - 0.034 * Math.cos(a),
      y: 1.17,
      w: 1.133,
      h: 2.3,
      d: 0.098,
    }
  }
  const door = index === 0,
    side = index % 2 === 1 ? -1 : 1
  const a = open * (door ? 1.53 : side * 1.66)
  const dx = door ? 0.76 : -side * 0.297,
    dz = door ? 0.034 : 0
  const x = door ? -0.76 : (index < 3 ? -3.14 : 3.14) + side * 0.599,
    z = door ? 0.064 : -6.283
  return {
    name: hingeNames[index],
    x: x + Math.cos(a) * dx + Math.sin(a) * dz,
    y: door ? 1.17 : 1.15,
    z: z - Math.sin(a) * dx + Math.cos(a) * dz,
    a,
    w: door ? 1.52 : 0.587,
    d: door ? 0.095 : 0.043,
    h: door ? 2.295 : 2.008,
  }
}
export const solids = (doors: number[]) => fixed.concat(doors.map((v, i) => hinge(i, v)))
export function local(p: Point, b: Box) {
  const c = Math.cos(b.a),
    s = Math.sin(b.a),
    x = p.x - b.x,
    z = p.z - b.z
  return { x: c * x - s * z, y: p.y - b.y, z: s * x + c * z }
}
export function horizontalDistance(p: Point, b: Box) {
  const u = local(p, b)
  return Math.hypot(Math.max(0, Math.abs(u.x) - b.w / 2), Math.max(0, Math.abs(u.z) - b.d / 2))
}
// Slab ray test shared by authoritative targeting, prediction, audio occlusion and torch clipping.
export function ray(p: Point, d: Point, b: Box, pad = 0) {
  const v = local(p, b),
    c = Math.cos(b.a),
    s = Math.sin(b.a)
  let near = 0,
    far = Infinity
  for (const [x, u, r] of [
    [v.x, c * d.x - s * d.z, b.w / 2],
    [v.y, d.y, b.h / 2],
    [v.z, s * d.x + c * d.z, b.d / 2],
  ]) {
    if (Math.abs(u) < 1e-7) {
      if (Math.abs(x) > r + pad) return Infinity
      continue
    }
    const t = (-r - pad - x) / u,
      w = (r + pad - x) / u
    near = Math.max(near, Math.min(t, w))
    far = Math.min(far, Math.max(t, w))
    if (near > far) return Infinity
  }
  return near
}
export function visible(from: Point, to: Point, boxes: Box[], slack = 0.025) {
  const dir = { x: to.x - from.x, y: to.y - from.y, z: to.z - from.z }
  const limit = 1 - slack / Math.max(0.01, distance(from, to))
  return !boxes.some((b) => ray(from, dir, b) < limit)
}
export type Target = {
  op: 'push' | 'clean' | 'pick' | 'hide' | 'report' | 'exit' | 'door' | 'switch' | 'catch' | 'hint'
  id: number
  label: string
  spot?: string
}
export const spots: Box[] = [
  ...[-1, 1].map((s) => ({
    name: s < 0 ? 'West bed' : 'East bed',
    x: s * 3.39,
    y: 0.35,
    z: -2.79,
    w: 1.36,
    h: 0.7,
    d: 2.38,
    a: 0,
  })),
  ...[-1, 1].map((s) => ({
    name: s < 0 ? 'West almirah' : 'East almirah',
    x: s * 3.14,
    y: 1.05,
    z: -6.55,
    w: 1.14,
    h: 1.9,
    d: 0.49,
    a: 0,
  })),
  { name: 'Dustbin', x: 1.64, y: 0.26, z: -5.843, w: 0.4, d: 0.4, h: 0.52, a: 0 },
]
for (const r of wing) {
  spots.push(
    { ...spots[0], x: r.bed, z: 5.85, name: r.number + ' bed' },
    { ...spots[4], x: r.bin, z: 7.57, name: r.number + ' bin' },
  )
}
export const rocker = { x: -1.162, y: 1.37, z: -0.092 }
export function target(p: Player, state: State, role: Role): Target | undefined {
  const origin = eye(p),
    dir = look(p),
    boxes = solids(state.doors)
  const held = state.items.find((i) => i.owner === p.id)
  function aimed(at: Point, r: number, max = 2.25) {
    const t = distance(origin, at)
    return t < max && distance(at, advance(origin, dir, t)) < r + 0.041 * t && visible(origin, at, boxes)
  }
  if (p.caught || p.escaped || staggered(p, state.time)) return
  if (role === 'Hosteler' && canSteal(state)) {
    const guard = state.players.find((other) => other.warden && other.online)
    if (guard) {
      const chest = { ...eye(guard), y: eye(guard).y - 0.23 }
      if (aimed(chest, 0.68, 2.05) && visible(origin, eye(guard), boxes))
        return { op: 'push', id: state.players.indexOf(guard), label: 'Push Warden · Take key' }
    }
  }
  if (role === 'Hosteler' && aimed(exitPoint, 0.84, 1.95)) {
    if (state.unlocked) return { op: 'hint', id: 0, label: 'Run through the exit' }
    if (state.keyOwner === p.id) return { op: 'exit', id: 0, label: 'Unlock exit' }
    return {
      op: 'hint',
      id: 0,
      label: state.keyOwner
        ? 'Wait for the key holder'
        : canSteal(state)
          ? 'Push the Warden for the key'
          : 'Find all eight items first',
    }
  }
  if (role === 'Saboteur' || (role === 'Warden' && state.entry)) {
    for (const other of state.players) {
      if (other.id === p.id || other.warden || other.escaped || other.caught || !other.online) continue
      const chest = { ...eye(other), y: eye(other).y - 0.25 }
      if (aimed(chest, 0.49, role === 'Warden' ? 1.95 : 7) && visible(origin, eye(other), boxes)) {
        if (role === 'Saboteur')
          return { op: 'report', id: state.players.indexOf(other), label: 'Report ' + other.name }
        return { op: 'catch', id: state.players.indexOf(other), label: 'Try catch · ' + other.name }
      }
    }
  }
  if (!held && role === 'Hosteler') {
    const pick = state.items
      .filter(
        (i) =>
          i.state === 'EXPOSED' &&
          aimed(i, i.brokenAt !== undefined ? 0.26 : Math.max(0.095, items[i.id].w * 0.64), 2.42),
      )
      .sort(
        (a, b) =>
          distance(a, advance(origin, dir, distance(a, origin))) -
          distance(b, advance(origin, dir, distance(b, origin))),
      )[0]
    if (pick?.brokenAt !== undefined) return { op: 'clean', id: pick.id, label: 'Clean up broken glass' }
    if (pick) return { op: 'pick', id: pick.id, label: 'Pick up ' + items[pick.id].label.toLowerCase() }
  }
  if (aimed(rocker, 0.15, 1.95))
    return { op: 'switch', id: 0, label: state.light ? 'Turn lights off' : 'Turn lights on' }
  let limit = 2.12,
    hit: Box | undefined
  for (const b of boxes) {
    const t = ray(origin, dir, b)
    if (t < limit) {
      limit = t
      hit = b
    }
  }
  const h = hit ? hingeNames.indexOf(hit.name) : -1
  if (h >= 0) {
    const entrance = h === 0 || h >= 5
    const opened = Math.abs(state.doors[h]) > 0.4
    return {
      op: 'door',
      id: h,
      label:
        entrance && !state.entry && role === 'Warden'
          ? Math.abs(state.doors[h]) > 0.05
            ? 'Close door'
            : 'Peek through door'
          : (opened ? 'Close ' : 'Open ') + (entrance ? 'room ' + (h ? wing[h - 5].number : 207) : 'almirah'),
    }
  }
  if (role === 'Hosteler' && held) {
    for (const [i, b] of spots.entries()) {
      if (ray(origin, dir, b, 0.04) > Math.min(2.1, limit + 0.17)) continue
      if ((i === 2 || i === 3) && Math.max(...state.doors.slice(i * 2 - 3, i * 2 - 1)) < 0.65) continue
      const bed = b.name.endsWith('bed'),
        bin = b.name.toLowerCase().endsWith('bin')
      if (bed && !p.crouch) return { op: 'hint', label: 'Crouch to reach under bed', id: i }
      if (bin && [0, 2].includes(held.id)) return { op: 'hint', id: i, label: 'Too large for dustbin' }
      return {
        op: 'hide',
        spot: b.name,
        id: i,
        label: bed ? 'Hide under bed' : bin ? 'Hide in dustbin' : 'Hide in almirah',
      }
    }
  }
}
// Keep a little space for the pack and the Warden's torch beyond two 30 cm
// capsules. Students can still pass each other in narrow doorways.
export const wardenClearance = 0.76
export function limitTravel(p: Player, players: Player[], dx: number, dz: number, slide = true) {
  for (const other of players) {
    if (other.warden === p.warden || !other.online || other.caught || other.escaped) continue
    const x = p.x - other.x,
      z = p.z - other.z
    const distance = Math.hypot(x, z)
    if (distance < 1e-6) continue
    // Only remove travel towards the other body. Never push a stationary
    // player, or prevent someone from backing out after reconnecting.
    const approach = -(x * dx + z * dz) / distance
    const room = Math.max(0, distance - wardenClearance)
    // Rapier returns float32 displacements. A tangent can pick up a tiny
    // inward component in the second pass. Scaling by zero would cancel
    // the entire sideways step even though the character is sliding away.
    if (approach <= room) continue
    // Project sub-0.5 mm errors back onto the tangent, well inside
    // the controller's 9 mm contact offset. Never relax body clearance.
    // At head-on contact, don't amplify sub-millimetre floor jitter into
    // a sideways drift on each subsequent sprint frame.
    if (slide && Math.abs(x * dz - z * dx) < distance * approach * 0.01) {
      dx = (-x * room) / distance
      dz = (-z * room) / distance
    } else if (slide || approach - room < 0.0005) {
      dx += (x * (approach - room)) / distance
      dz += (z * (approach - room)) / distance
    } else {
      // After wall sliding, only shorten the resolved segment. A second
      // sideways correction could put the player through the door frame.
      dx *= room / approach
      dz *= room / approach
    }
  }
  return { x: dx, z: dz }
}
export function predict(
  p: Player,
  dx: number,
  dz: number,
  boxes: Box[],
  players: Player[] = [],
  patrol = false,
) {
  const move = limitTravel(p, players, dx, dz)
  const test = { ...p }
  const allowed = () =>
    !boxes.some(
      (b) =>
        b.y + b.h / 2 > 0.12 &&
        b.y - b.h / 2 < (p.crouch ? 1.18 : 1.78) &&
        horizontalDistance(test, b) < 0.299 &&
        horizontalDistance(test, b) < horizontalDistance(p, b) - 1e-7,
    )
  test.x += move.x
  test.z += move.z
  // A diagonal escape can be valid even if the first axis alone would
  // press into a rotated leaf. Try the complete vector before sliding.
  if (!allowed()) {
    test.z = p.z
    if (!allowed()) test.x = p.x
    test.z += move.z
    if (!allowed()) test.z = p.z
  }
  const step = limitTravel(
    p,
    players,
    clamp(test.x, -7.1, 7.1) - p.x,
    (patrol ? clamp(test.z, 0.46, 2.68) : clamp(test.z, -6.9, 9.21)) - p.z,
    false,
  )
  return { x: p.x + step.x, z: p.z + step.z }
}

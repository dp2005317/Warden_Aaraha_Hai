import { Quaternion } from 'three'
import { create } from 'zustand'
import { idle, clamp, velocity, type Input, type Player, type State } from '../../../shared/game'
import {
  fixed,
  hinge,
  hingeNames,
  limitTravel,
  horizontalDistance,
  items,
  predict,
  target,
  type Box,
  type Target,
} from '../../../shared/scene'
import { act, frames, latest, serverTime, socket, useSession } from '../stores/session'
import { useSettings } from '../stores/settings'
export const hud = create<{
  lockFailed: boolean
  paused: boolean
  objective: boolean
  inspect: boolean
  prompt?: Target
  third: boolean
  side: number
  touchMode: 'walk' | 'sprint' | 'crouch'
  captured: boolean
}>(() => ({
  lockFailed: false,
  paused: false,
  objective: false,
  inspect: false,
  third: false,
  side: 1,
  touchMode: 'walk',
  captured: false,
}))
const set = hud.setState
const keys = new Set<string>()
let seq = 0,
  history: { cmd: Input; dt: number }[] = [],
  last: State | undefined,
  body: Player | undefined
let yaw = 0,
  pitch = 0
const touch = { right: 0, forward: 0 }
export const controls = {
  aim(dx: number, dy: number) {
    const factor = 0.0021 * useSettings.getState().sensitivity
    yaw -= dx * factor
    pitch = clamp(pitch - dy * factor, -1.47, 1.47)
  },
  stick(x: number, y: number) {
    const length = Math.hypot(x, y)
    const magnitude = clamp((length - 0.09) / 0.91, 0, 1)
    const response = (magnitude * (0.62 + 0.38 * magnitude)) / Math.max(length, 0.001)
    touch.right = x * response
    touch.forward = y * response
  },
  view(swap = false) {
    if (!useSession.getState().thirdPerson || hud.getState().paused) return
    if (swap) set({ side: -hud.getState().side })
    else set({ third: !hud.getState().third })
  },
  use() {
    send()
    const t = hud.getState().prompt
    if (t && t.op !== 'hint') act('use', t.op + ':' + t.id)
  },
  gait(mode: 'crouch' | 'sprint') {
    set({ touchMode: hud.getState().touchMode === mode ? 'walk' : mode })
    send()
  },
  releaseTouch() {
    controls.stick(0, 0)
    set({ touchMode: 'walk', inspect: false })
  },
  pause() {
    keys.clear()
    controls.releaseTouch()
    set({ paused: true, inspect: false, objective: false, lockFailed: false })
    if (document.pointerLockElement) document.exitPointerLock()
  },
  resume(drag = false) {
    const canvas = document.querySelector<HTMLCanvasElement>('.world canvas')
    if (drag || useSettings.getState().touch || document.pointerLockElement || !canvas?.requestPointerLock) {
      set({ paused: false, lockFailed: drag })
      return
    }
    // Wait for pointerlockchange before resuming a paused chase. Chrome may
    // reject a new lock immediately after the user releases it with Escape.
    const failed = () => {
      if (canvas.isConnected && !document.pointerLockElement) set({ lockFailed: true })
    }
    try {
      canvas.requestPointerLock()?.catch(failed)
    } catch {
      failed()
    }
  },
}
function read(): Input {
  const b = useSettings.getState().bindings,
    h = hud.getState()
  if (h.paused || latest()?.phase !== 'playing') return { ...idle, yaw, pitch, seq }
  return {
    seq,
    yaw,
    pitch,
    crouch: keys.has(b.Crouch) || h.touchMode === 'crouch',
    sprint:
      keys.has(b.Sprint) ||
      (h.touchMode === 'sprint' && !!(touch.forward || touch.right)) ||
      (b.Sprint === 'ShiftLeft' && keys.has('ShiftRight') && !Object.values(b).includes('ShiftRight')),
    forward: clamp(Number(keys.has(b.Forward)) - Number(keys.has(b.Back)) + touch.forward, -1, 1),
    right: clamp(Number(keys.has(b.Right)) - Number(keys.has(b.Left)) + touch.right, -1, 1),
  }
}
function send() {
  if (!socket.connected || !latest() || latest().paused) return
  seq++
  socket.volatile.emit('input', read())
}
function filmActive() {
  const { capture } = useSession.getState()
  return capture === 'playing' || capture === 'escaping'
}
export function install(canvas: HTMLCanvasElement) {
  const me = latest()!.players.find((p) => p.id === useSession.getState().id)!
  yaw = me.yaw
  pitch = me.pitch
  seq = me.ack
  last = body = undefined
  history = []
  keys.clear()
  set({
    paused: !!latest()?.paused,
    lockFailed: false,
    objective: false,
    inspect: false,
    third: false,
    side: 1,
    prompt: undefined,
    touchMode: 'walk',
    captured: false,
  })
  function clear() {
    keys.clear()
    controls.releaseTouch()
    set({ objective: false, inspect: false })
  }
  const unsubscribe = hud.subscribe((next, prev) => {
    if (next.paused !== prev.paused && latest()?.practice && socket.connected)
      socket.emit('pause', next.paused)
  })
  const reconnect = () => {
    if (latest()?.practice && hud.getState().paused !== !!latest().paused)
      socket.emit('pause', hud.getState().paused)
  }
  socket.on('role', reconnect)
  function key(e: KeyboardEvent) {
    const b = useSettings.getState().bindings,
      down = e.type === 'keydown'
    if (e.repeat || e.defaultPrevented || filmActive()) return
    if (e.code === 'Escape' && down) {
      if (hud.getState().paused) controls.resume()
      else controls.pause()
      return
    }
    if (hud.getState().paused) return
    if (!Object.values(b).includes(e.code) && e.code !== 'ShiftRight') return
    e.preventDefault()
    if (down) keys.add(e.code)
    else keys.delete(e.code)
    if ([b.Forward, b.Back, b.Left, b.Right, b.Crouch, b.Sprint, 'ShiftRight'].includes(e.code)) send()
    if (e.code === b.Objective) set({ objective: down })
    if (!down) return
    if (e.code === b.Camera) controls.view()
    if (e.code === b.Shoulder) controls.view(true)
    if (e.code === b.Interact) controls.use()
    if (e.code === b.Flashlight) act('flash')
    if (e.code === b.Drop) act('drop')
  }
  function look(e: MouseEvent) {
    if (
      !hud.getState().paused &&
      !useSettings.getState().touch &&
      (document.pointerLockElement === canvas || (e.buttons === 1 && e.target === canvas))
    )
      controls.aim(e.movementX, e.movementY)
  }
  function mouse(e: MouseEvent) {
    if (hud.getState().paused || useSettings.getState().touch) return
    if (document.pointerLockElement !== canvas) {
      controls.resume()
      return
    }
    if (e.button === 0) controls.use()
    if (e.button === 2) set({ inspect: true })
  }
  function release(e: MouseEvent) {
    if (e.button === 2) set({ inspect: false })
  }
  function lock() {
    const captured = document.pointerLockElement === canvas
    set({ captured })
    if (captured) set({ paused: false, lockFailed: false })
    else if (!useSettings.getState().touch && useSession.getState().screen === 'game' && !filmActive())
      controls.pause()
  }
  const context = (e: Event) => e.preventDefault()
  const rejected = () => {
    if (!document.pointerLockElement) set({ lockFailed: true })
  }
  document.addEventListener('pointerlockerror', rejected)
  document.addEventListener('pointerlockchange', lock)
  window.addEventListener('keydown', key)
  window.addEventListener('keyup', key)
  window.addEventListener('blur', clear)
  window.addEventListener('mousemove', look)
  window.addEventListener('mouseup', release)
  canvas.addEventListener('mousedown', mouse)
  canvas.addEventListener('contextmenu', context)
  const timer = setInterval(send, 1000 / 30)
  return () => {
    unsubscribe()
    socket.off('role', reconnect)
    clearInterval(timer)
    set({ prompt: undefined, paused: false, captured: false })
    clear()
    history = []
    last = body = undefined
    seq = yaw = pitch = 0
    document.removeEventListener('pointerlockerror', rejected)
    document.removeEventListener('pointerlockchange', lock)
    window.removeEventListener('keydown', key)
    window.removeEventListener('keyup', key)
    window.removeEventListener('blur', clear)
    window.removeEventListener('mousemove', look)
    window.removeEventListener('mouseup', release)
    canvas.removeEventListener('mousedown', mouse)
    canvas.removeEventListener('contextmenu', context)
    if (document.pointerLockElement === canvas) document.exitPointerLock()
  }
}
const localBoxes: Box[] = [...fixed, ...hingeNames.map((_, j) => hinge(j, 0))]
const localDoorCache: number[] = Array(hingeNames.length).fill(NaN)
const localHingeStart = fixed.length
export function localPlayer(s: State, dt: number) {
  const { id, role } = useSession.getState()
  const p = s.players.find((q) => q.id === id)!
  const held = s.items.find((i) => i.owner === id),
    weight = held ? items[held.id].mass : 0
  for (let j = 0; j < s.doors.length; j++) {
    const angle = s.doors[j]
    if (angle !== localDoorCache[j]) {
      localDoorCache[j] = angle
      localBoxes[localHingeStart + j] = hinge(j, angle)
    }
  }
  const boxes = localBoxes
  const step = (p: Player, cmd: Input, t: number) => {
    if (
      socket.connected &&
      (cmd.crouch ||
        !p.crouch ||
        !boxes.some((b) => b.y - b.h / 2 < 1.78 && b.y + b.h / 2 > 1.18 && horizontalDistance(p, b) < 0.299))
    )
      p.crouch = cmd.crouch
    Object.assign(p, velocity(p, cmd, weight, t, s.time))
    const next = predict(p, p.vx * t, p.vz * t, boxes, s.players, p.warden && !s.entry)
    if (t > 0) {
      p.vx = (next.x - p.x) / t
      p.vz = (next.z - p.z) / t
    }
    Object.assign(p, next)
  }
  if (last !== s || !body) {
    const correction = { ...p }
    history = history.filter((r) => r.cmd.seq > p.ack)
    for (const r of history) step(correction, r.cmd, r.dt)
    if (body && last && Math.hypot(correction.x - body.x, correction.z - body.z) < 0.35) {
      const gain = 1 - Math.exp(-0.014 * clamp(s.time - last.time, 8, 100))
      const blend = limitTravel(
        correction,
        s.players,
        (body.x - correction.x) * (1 - gain),
        (body.z - correction.z) * (1 - gain),
        false,
      )
      correction.x += blend.x
      correction.z += blend.z
    }
    body = correction
    last = s
  }
  if (p.stamina <= 0 && hud.getState().touchMode === 'sprint') controls.gait('sprint')
  const cmd = read()
  if (!p.escaped && !p.caught && !s.paused && s.phase === 'playing') {
    step(body, cmd, dt)
    history.push({ cmd, dt })
    if (history.length > 32) history.shift()
  }
  body.yaw = yaw
  body.pitch = pitch
  const prompt = target(body, s, role!)
  if (hud.getState().prompt?.label !== prompt?.label || hud.getState().prompt?.id !== prompt?.id)
    set({ prompt })
  return body
}
const Tlerp = (a: number, b: number, t: number) => a + (b - a) * t
const rotation = new Quaternion(),
  endRotation = new Quaternion()
export function interpolated(s: State, me: Player) {
  const time = serverTime() - 95
  const i = frames.findIndex((v) => v.time >= time)
  if (i < 1) return s
  const a = frames[i - 1],
    b = frames[i],
    t = b.time <= a.time ? 1 : clamp((time - a.time) / (b.time - a.time), 0, 1)
  return {
    ...s,
    // A nearby swing moves a full arm's length in the interpolation buffer.
    // Use the live leaf for aiming, collision and hand contact within reach.
    doors: b.doors.map((angle, j) => {
      if (angle === s.doors[j] && a.doors[j] === angle) return angle
      if (horizontalDistance(me, hinge(j, s.doors[j])) < 2.4) return s.doors[j]
      return Tlerp(a.doors[j], angle, t)
    }),
    items: s.items.map((item, j) => {
      const prev = a.items[j],
        next = b.items[j]
      if (item.brokenAt !== undefined) return item
      if (item.state !== 'EXPOSED' || prev.state !== 'EXPOSED' || next.state !== 'EXPOSED') return item
      if (
        prev.x === next.x &&
        prev.y === next.y &&
        prev.z === next.z &&
        prev.rot.every((v, k) => v === next.rot[k])
      )
        return next
      return {
        ...item,
        x: Tlerp(prev.x, next.x, t),
        y: Tlerp(prev.y, next.y, t),
        z: Tlerp(prev.z, next.z, t),
        rot: rotation
          .fromArray(prev.rot)
          .slerp(endRotation.fromArray(next.rot), t)
          .toArray() as typeof item.rot,
      }
    }),
    players: b.players.map((p, j) => {
      const q = a.players[j],
        angle = p.yaw - q.yaw
      // Delayed render poses must respect contact with the predicted local body.
      const live = s.players[j]
      const offset = limitTravel(live, [me], Tlerp(q.x, p.x, t) - live.x, Tlerp(q.z, p.z, t) - live.z, false)
      return {
        ...live,
        gait: ((q.gait ?? 0) + ((((p.gait ?? 0) - (q.gait ?? 0) + 1.5) % 1) - 0.5) * t + 1) % 1,
        y: Tlerp(q.y, p.y, t),
        x: live.x + offset.x,
        z: live.z + offset.z,
        yaw: q.yaw + Math.atan2(Math.sin(angle), Math.cos(angle)) * t,
        pitch: Tlerp(q.pitch, p.pitch, t),
      }
    }),
  }
}

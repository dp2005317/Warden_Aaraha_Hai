import type { Point, Sound, Player } from '../../../shared/game'
import { eye, look, distance } from '../../../shared/game'
import { visible, solids } from '../../../shared/scene'
import { useSettings } from '../stores/settings'
import { Recordings } from './recordings'

let ctx: AudioContext,
  recordings: Recordings,
  master: GainNode,
  fx: GainNode,
  bed: GainNode,
  score: GainNode,
  reverb: ConvolverNode
let listener: Point | undefined,
  doors = [0, 0, 0, 0, 0],
  nextBeat = 0,
  nextBreath = 0
let scenePaused = false

export function pauseScene(paused: boolean) {
  if (scenePaused === paused || !ctx) return
  scenePaused = paused
  recordings.pause(paused)
  mix()
}

function mix() {
  if (!ctx) return
  const s = useSettings.getState()
  for (const [node, v] of [
    [master, s.volume],
    [fx, s.effects],
    [bed, scenePaused ? 0 : s.ambient],
    [score, scenePaused ? 0 : s.music],
  ] as const)
    node.gain.setTargetAtTime(v / 100, ctx.currentTime, 0.05)
}
useSettings.subscribe(mix)
export function unlock() {
  if (ctx) {
    if (ctx.state === 'suspended') void ctx.resume()
    return
  }
  ctx = new AudioContext()
  recordings = new Recordings(ctx)
  master = ctx.createGain()
  const limiter = ctx.createDynamicsCompressor()
  limiter.threshold.value = -5
  limiter.knee.value = 4
  limiter.ratio.value = 14
  limiter.attack.value = 0.003
  limiter.release.value = 0.18
  master.connect(limiter).connect(ctx.destination)
  function channel() {
    const node = ctx.createGain()
    node.connect(master)
    return node
  }
  fx = channel()
  bed = channel()
  score = channel()
  mix()
  reverb = ctx.createConvolver()
  const ir = ctx.createBuffer(2, ctx.sampleRate * 0.7, ctx.sampleRate)
  for (let n = 0; n < 2; n++) {
    const a = ir.getChannelData(n)
    for (let i = 0; i < a.length; i++) a[i] = (Math.random() * 2 - 1) * (1 - i / a.length) ** 4
  }
  reverb.buffer = ir
  const wet = ctx.createGain()
  wet.gain.value = 0.145
  reverb.connect(wet)
  wet.connect(fx)
}
export function sound({ source, kind, strength }: Sound) {
  if (!ctx || !listener) return
  const handling = kind === 'pickup' || kind === 'hide'
  const height = handling || kind === 'keys' || kind === 'click' ? 1.05 : 0.14
  const origin = { ...source, y: Math.max(height, source.y) }
  const pan = ctx.createPanner()
  pan.panningModel = 'HRTF'
  pan.refDistance = 1.8
  pan.rolloffFactor = 0.8
  pan.positionX.value = origin.x
  pan.positionY.value = origin.y
  pan.positionZ.value = origin.z
  const filter = ctx.createBiquadFilter()
  const muffled = !visible(listener, origin, solids(doors), 0.1)
  filter.Q.value = 0.54
  filter.frequency.value = muffled ? 640 : kind === 'keys' ? 3500 : kind === 'push' ? 1150 : 14000
  pan.connect(filter)
  filter.connect(fx)
  filter.connect(reverb)
  const volume = Math.min(0.65, 0.08 + strength * 0.013)
  if (kind === 'step' || kind === 'boot') {
    recordings.step(pan, kind === 'boot', strength)
  } else if (handling) {
    recordings.handle(pan, kind === 'hide')
  } else if (kind === 'card') {
    recordings.play('carton', pan, volume, 0.88 + Math.random() * 0.18)
  } else if (kind === 'plastic') {
    recordings.play('plastic', pan, volume, 0.83 + Math.random() * 0.17)
  } else if (kind === 'foil') {
    recordings.crinkle(pan, Math.min(0.62, volume * 2.1))
  } else if (kind === 'alert' || kind === 'inspection') {
    recordings.foreground()
    if (kind === 'alert') recordings.play('breath', fx, 0.105, 0.91)
    recordings.play('knock', pan, kind === 'alert' ? 0.72 : 0.46, kind === 'alert' ? 0.88 : 0.76)
  } else if (kind === 'keys') {
    recordings.play('keys', pan, 0.21, 0.82)
  } else if (kind === 'push') {
    recordings.play('carton', pan, 0.48, 0.72)
    recordings.handle(pan, true)
  } else if (kind === 'sweep') {
    recordings.play('shatter', pan, 0.41, 0.79, 0.23, 0.95)
  } else if (kind === 'shatter') {
    recordings.foreground()
    recordings.play('shatter', pan, 0.88, 0.94 + Math.random() * 0.09)
  } else if (kind === 'metal' || kind === 'can') {
    recordings.play(kind === 'metal' ? 'kettle' : 'can', pan, volume * 1.24, 0.84 + Math.random() * 0.19)
  } else if (kind === 'locker' || kind === 'close') {
    recordings.play(kind === 'locker' ? 'locker' : 'latch', pan, 0.52, 0.87 + Math.random() * 0.17)
  } else if (kind === 'switch' || kind === 'click') {
    recordings.play('switch', pan, kind === 'switch' ? 0.4 : 0.25, strength > 4 ? 1 : 0.83)
  } else if (kind === 'door') {
    recordings.play('creak', pan, 0.31, 0.81 + Math.random() * 0.2)
  } else if (kind === 'caught') {
    recordings.foreground()
    recordings.play('impact', pan, 0.55, 0.94)
  }
}
export function rainPhase() {
  return recordings?.rainPhase() ?? 0
}
export function audioFrame(p?: Player, warden?: Player, angles = doors, pressure = 0) {
  if (!ctx) return
  listener = p && eye(p)
  doors = p ? angles : []
  if (!p || !listener) {
    pauseScene(false)
    recordings.leave()
    nextBeat = nextBreath = 0
    return
  }
  const danger = !p.warden && warden ? Math.max(0, 1 - distance(p, warden) / 6.2) : 0
  const nearWindow = Math.min(1, Math.max(0, (-p.z - 2) / 4.6))
  recordings.scene(bed, score, nearWindow, danger, pressure)
  const dir = look(p),
    l = ctx.listener
  if (l.positionX) {
    l.positionX.value = p.x
    l.positionY.value = listener.y
    l.positionZ.value = p.z
    l.forwardX.value = dir.x
    l.forwardY.value = dir.y
    l.forwardZ.value = dir.z
  } else {
    l.setPosition(p.x, listener.y, p.z)
    l.setOrientation(dir.x, dir.y, dir.z, 0, 1, 0)
  }
  const t = ctx.currentTime
  if (t > nextBreath) {
    const tension = Math.max(1 - p.stamina / 100, warden && !p.warden ? 1 - distance(p, warden) / 5 : 0)
    if (tension > 0.13) recordings.pant(bed, tension)
    nextBreath = t + (tension > 0.13 ? 3.67 - 1.8 * tension : 0.27)
  }
  if (!p.warden && warden && t > nextBeat) {
    if (danger > 0.18) recordings.play('heart', fx, danger * 0.44, 0.92 + 0.26 * danger)
    nextBeat = t + (danger > 0.18 ? 1.01 - 0.45 * danger : 0.16)
  }
}

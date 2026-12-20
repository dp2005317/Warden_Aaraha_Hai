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
  buzz: GainNode,
  hiss: AudioBuffer,
  reverb: ConvolverNode
let listener: Point | undefined,
  doors = [0, 0, 0, 0, 0],
  nextBeat = 0,
  nextBreath = 0,
  nextWind = 0
function mix() {
  if (!ctx) return
  const s = useSettings.getState()
  for (const [node, v] of [
    [master, s.volume],
    [fx, s.effects],
    [bed, s.ambient],
    [score, s.music],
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
  hiss = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate)
  const data = hiss.getChannelData(0)
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1
  reverb = ctx.createConvolver()
  const ir = ctx.createBuffer(2, ctx.sampleRate * 0.83, ctx.sampleRate)
  for (let n = 0; n < 2; n++) {
    const a = ir.getChannelData(n)
    for (let i = 0; i < a.length; i++) a[i] = (Math.random() * 2 - 1) * (1 - i / a.length) ** 4
  }
  reverb.buffer = ir
  const wet = ctx.createGain()
  wet.gain.value = 0.22
  reverb.connect(wet)
  wet.connect(fx)
  function hum(freq: number, gain: number, out: AudioNode) {
    const g = ctx.createGain()
    g.gain.value = gain
    const osc = ctx.createOscillator()
    osc.frequency.value = freq
    osc.connect(g)
    g.connect(out)
    osc.start()
    return g
  }
  hum(48, 0.013, bed)
  hum(49.35, 0.008, bed)
  hum(73.41, 0.007, score)
  hum(36.71, 0.015, score)
  buzz = hum(100, 0, bed)
  const wind = ctx.createBufferSource()
  wind.buffer = hiss
  wind.loop = true
  const lp = ctx.createBiquadFilter()
  lp.frequency.value = 220
  const g = ctx.createGain()
  g.gain.value = 0.062
  wind.connect(lp)
  lp.connect(g)
  g.connect(bed)
  wind.start()
}
function pulse(
  bus: AudioNode,
  freq: number,
  end: number,
  vol: number,
  len: number,
  delay = 0,
  noise = false,
) {
  const time = ctx.currentTime + delay,
    g = ctx.createGain()
  g.gain.setValueAtTime(0.00001, time)
  g.gain.exponentialRampToValueAtTime(vol, time + 0.009)
  g.gain.exponentialRampToValueAtTime(0.00001, time + len)
  g.connect(bus)
  if (noise) {
    const src = ctx.createBufferSource(),
      f = ctx.createBiquadFilter()
    f.type = 'bandpass'
    f.frequency.setValueAtTime(freq, time)
    f.frequency.exponentialRampToValueAtTime(end, time + len)
    f.Q.value = 0.72
    src.buffer = hiss
    src.connect(f)
    f.connect(g)
    src.start(time)
    src.stop(time + len)
  } else {
    const src = ctx.createOscillator()
    src.frequency.setValueAtTime(freq, time)
    src.frequency.exponentialRampToValueAtTime(end, time + len)
    src.connect(g)
    src.start(time)
    src.stop(time + len)
  }
}
export function menuSound(select = false) {
  if (!ctx) return
  pulse(fx, select ? 208 : 355, 65, 0.069, 0.136)
  pulse(fx, 1600, 520, 0.12, 0.068, 0, true)
}
function shout(kind: string) {
  if (!window.speechSynthesis || speechSynthesis.speaking) return
  const voice = speechSynthesis
    .getVoices()
    .find((v) => v.localService && v.lang.replace('_', '-') === 'hi-IN')
  if (!voice) return
  const line = new SpeechSynthesisUtterance(
    kind === 'alert' ? 'दरवाज़ा खोलो!' : kind === 'caught' ? 'मुझे सब पता है।' : 'कौन है अंदर?',
  )
  line.voice = voice
  line.pitch = 0.69
  line.rate = 0.88
  const s = useSettings.getState()
  line.volume = (s.volume * s.effects) / 17500
  speechSynthesis.speak(line)
}
export function sound({ source, kind, strength }: Sound) {
  if (!ctx || !listener) return
  if (['alert', 'keys', 'caught'].includes(kind)) shout(kind)
  const origin = { ...source, y: Math.max(0.14, source.y) }
  const pan = ctx.createPanner()
  pan.panningModel = 'HRTF'
  pan.refDistance = 1.8
  pan.rolloffFactor = 0.8
  pan.positionX.value = origin.x
  pan.positionY.value = origin.y
  pan.positionZ.value = origin.z
  const filter = ctx.createBiquadFilter()
  const muffled = !visible(listener, origin, solids(doors), 0.1)
  filter.frequency.value = muffled ? 550 : 14000
  pan.connect(filter)
  filter.connect(fx)
  filter.connect(reverb)
  const volume = Math.min(0.65, 0.08 + strength * 0.013)
  if (kind === 'step' || kind === 'boot') {
    if (recordings.step(pan, kind === 'boot', strength)) return
    const v = kind === 'boot' ? 0.38 : strength < 1 ? 0.038 : 0.18
    pulse(pan, kind === 'boot' ? 131 : 187, 46, v, 0.23)
    pulse(pan, 680, 140, v, 0.29, 0.01, true)
    if (kind === 'boot')
      for (const freq of [2380, 3120, 4240])
        pulse(pan, freq, freq * 0.98, 0.023, 0.19 + Math.random() * 0.13, 0.035 + Math.random() * 0.07)
  } else if (['glass', 'metal', 'can', 'keys', 'alert', 'locker'].includes(kind)) {
    if (kind === 'alert' || (kind === 'keys' && strength === 20)) {
      recordings.play('breath', fx, 0.19, 0.92)
    }
    if (kind === 'keys' && recordings.play('keys', pan, 0.52, 0.96)) return
    const tone =
      kind === 'glass'
        ? 2674
        : kind === 'metal'
          ? 710
          : kind === 'can'
            ? 1260
            : kind === 'locker'
              ? 327
              : 2010
    for (let j = 0; j < 5; j++)
      pulse(
        pan,
        tone * (1 + j * 0.42),
        tone * (0.95 + j * 0.42),
        volume * 0.27,
        0.46 + j * 0.07,
        j * j * 0.021,
      )
    pulse(pan, 420, 72, volume, 0.51, 0, true)
    if (kind === 'alert') for (let j = 0; j < 3; j++) pulse(pan, 170, 58, 0.54, 0.3, j * 0.37)
  } else if (kind === 'door') {
    if (recordings.play('creak', pan, 0.34, 0.8 + Math.random() * 0.28)) return
    pulse(pan, 94, 151, 0.13, 1.06)
    pulse(pan, 298, 410, 0.047, 0.92)
    pulse(pan, 660, 170, 0.28, 1.1, 0.06, true)
  } else if (kind === 'caught') {
    if (recordings.play('impact', pan, 0.58, 0.94)) return
    pulse(fx, 310, 32, 0.45, 1.88)
    pulse(fx, 1950, 72, 0.54, 1.4, 0.01, true)
  } else {
    pulse(pan, kind === 'close' ? 120 : 730, 85, volume, 0.29)
    pulse(pan, 1800, 320, volume, 0.35, 0, true)
  }
}
export function audioFrame(p?: Player, warden?: Player, angles = doors, light = false) {
  if (!ctx) return
  listener = p && eye(p)
  doors = p ? angles : []
  buzz.gain.setTargetAtTime(light ? 0.018 : 0, ctx.currentTime, 0.12)
  if (!p || !listener) {
    recordings.leave()
    nextBeat = nextBreath = nextWind = 0
    return
  }
  const danger = !p.warden && warden ? Math.max(0, 1 - distance(p, warden) / 6.2) : 0
  const nearWindow = Math.min(1, Math.max(0, (-p.z - 2) / 4.6))
  recordings.scene(bed, score, nearWindow, danger)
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
    const gain = 0.008 + 0.038 * tension
    pulse(bed, 870, 1330, gain, 0.64, 0, true)
    pulse(bed, 1230, 510, gain * 1.23, 0.93, 0.73, true)
    nextBreath = t + 3.65 - 1.81 * tension
  }
  if (t > nextWind) {
    pulse(bed, 440, 790, 0.038, 1.5, 0, true)
    pulse(bed, 635, 300, 0.05, 1.6, 1.37, true)
    if (Math.random() < 0.45) for (let n = 0; n < 4; n++) pulse(bed, 4160, 4050, 0.005, 0.09, n * 0.21)
    nextWind = t + 3.38
  }
  if (!p.warden && warden && t > nextBeat) {
    const intensity = danger
    if (intensity) {
      pulse(fx, 85, 44, intensity * 0.19, 0.22)
      pulse(fx, 73, 40, intensity * 0.14, 0.2, 0.155)
    }
    nextBeat = t + 1.02 - 0.6 * intensity
  }
}

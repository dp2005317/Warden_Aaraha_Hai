// Source links and edit notes are shipped next to the local recordings.
const clips = [
  'handling',
  'carton',
  'plastic',
  'wrapper',
  'shoes',
  'boots',
  'creak',
  'keys',
  'impact',
  'breath',
  'shatter',
  'latch',
  'locker',
  'switch',
  'knock',
  'kettle',
  'can',
  'heart',
  'pant',
  'rain',
  'corridor',
  'pursuit',
] as const
type Clip = (typeof clips)[number]
type Loop = 'rain' | 'corridor' | 'pursuit'

export class Recordings {
  private buffers = new Map<Clip, AudioBuffer>()
  private lastStep = { shoes: -1, boots: -1 }
  private loops = new Map<Loop, { source: AudioBufferSourceNode; gain: GainNode }>()
  private nextMix = 0
  private lastCloth = -1
  private lastWrapper = -1
  private rainStart = 0
  private duckUntil = 0
  private breath = 0

  constructor(private ctx: AudioContext) {
    // Never delay input or replay a late download out of sync with a footfall.
    for (const name of clips) void this.load(name)
  }

  private async load(name: Clip) {
    const ext = name === 'corridor' || name === 'pursuit' || name === 'rain' ? 'mp3' : 'wav'
    try {
      const response = await fetch('/audio/' + name + '.' + ext)
      if (!response.ok) throw Error(String(response.status))
      this.buffers.set(name, await this.ctx.decodeAudioData(await response.arrayBuffer()))
    } catch {
      console.warn('Unavailable audio clip', name)
    }
  }

  play(name: Clip, bus: AudioNode, volume: number, rate = 1, offset = 0, duration?: number) {
    const buffer = this.buffers.get(name)
    if (!buffer) return false
    const source = this.ctx.createBufferSource()
    source.buffer = buffer
    source.playbackRate.value = rate
    const gain = this.ctx.createGain()
    gain.gain.value = volume
    source.connect(gain).connect(bus)
    source.start(this.ctx.currentTime, offset, duration)
    return true
  }

  pant(bus: AudioNode, exertion: number) {
    this.breath = (this.breath + 1 + Math.floor(Math.random() * 5)) % 6
    this.play('pant', bus, 0.038 + 0.123 * exertion, 0.91 + 0.21 * exertion, 2 * this.breath, 2)
  }

  foreground() {
    this.duckUntil = this.ctx.currentTime + 0.52
  }

  step(bus: AudioNode, heavy: boolean, strength: number) {
    if (heavy) this.foreground()
    const clip = heavy ? 'boots' : 'shoes'
    // Each 400 ms slot holds one footfall with a short fade to silence.
    const previous = this.lastStep[clip]
    const index = (previous + 1 + Math.floor(Math.random() * (previous < 0 ? 6 : 5))) % 6
    this.lastStep[clip] = index
    const level = heavy ? 0.69 : strength < 1 ? 0.063 : strength >= 4 ? 0.52 : 0.34
    const rate = (heavy ? 0.85 : strength >= 4 ? 1.075 : 0.975) + 0.073 * Math.random()
    return this.play(clip, bus, level, rate, 0.4 * index + 0.022, 0.378)
  }

  handle(bus: AudioNode, hiding: boolean) {
    this.lastCloth = (this.lastCloth + 1 + Math.floor(Math.random() * 5)) % 6
    this.play(
      'handling',
      bus,
      hiding ? 0.23 : 0.18,
      (hiding ? 0.8 : 0.99) + Math.random() * 0.1,
      this.lastCloth * 0.5,
      0.5,
    )
  }

  crinkle(bus: AudioNode, level: number) {
    this.lastWrapper = (this.lastWrapper + 1 + Math.floor(Math.random() * 3)) % 4
    this.play('wrapper', bus, level, 0.83 + Math.random() * 0.13, this.lastWrapper * 0.4, 0.4)
  }

  private loop(name: Loop, bus: AudioNode, level: number) {
    const buffer = this.buffers.get(name)
    if (!buffer) return
    let channel = this.loops.get(name)
    if (!channel) {
      const source = this.ctx.createBufferSource()
      source.buffer = buffer
      source.loop = true
      const gain = this.ctx.createGain()
      gain.gain.value = 0
      // The bowed harmonics can resemble a UI chime over the rain.
      // Keep the low strings, leaving the upper band for directional cues.
      let signal: AudioNode = source
      if (name !== 'rain') {
        for (let i = 0; i < (name === 'pursuit' ? 2 : 1); i++) {
          const filter = this.ctx.createBiquadFilter()
          filter.type = 'lowpass'
          filter.frequency.value = name === 'pursuit' ? 520 : 880
          filter.Q.value = -3
          signal = signal.connect(filter)
        }
      }
      signal.connect(gain).connect(bus)
      if (name === 'rain') this.rainStart = this.ctx.currentTime
      source.start()
      channel = { source, gain }
      this.loops.set(name, channel)
    }
    channel.gain.gain.setTargetAtTime(
      level,
      this.ctx.currentTime,
      this.ctx.currentTime < this.duckUntil ? 0.08 : 0.52,
    )
  }

  scene(ambient: AudioNode, score: AudioNode, nearWindow: number, danger: number, pressure: number) {
    if (this.ctx.currentTime < this.nextMix) return
    this.nextMix = this.ctx.currentTime + 0.1
    this.loop('rain', ambient, 0.113 + nearWindow * 0.098)
    // Both stems run through quiet sections. No restart when the Warden crosses a threshold.
    const space = this.ctx.currentTime < this.duckUntil ? 0.46 : 1
    this.loop('corridor', score, space * (0.095 + pressure * 0.052 - danger * 0.04))
    this.loop('pursuit', score, space * Math.max(pressure * 0.082, danger * 0.162))
  }

  private pausedAt = 0
  pause(paused: boolean) {
    const now = this.ctx.currentTime
    for (const { source } of this.loops.values()) source.playbackRate.setValueAtTime(paused ? 0 : 1, now)
    if (paused) this.pausedAt = now
    else if (this.loops.has('rain')) this.rainStart += now - this.pausedAt
  }

  rainPhase() {
    const duration = this.loops.get('rain')?.source.buffer?.duration
    return duration ? (this.ctx.currentTime - this.rainStart) % duration : 0
  }
  leave() {
    const now = this.ctx.currentTime
    for (const { source, gain } of this.loops.values()) {
      gain.gain.setTargetAtTime(0, now, 0.05)
      source.stop(now + 0.31)
    }
    this.loops.clear()
    this.nextMix = this.duckUntil = 0
  }
}

// Source links and edit notes are shipped next to the local recordings.
const clips = ['shoes', 'boots', 'creak', 'keys', 'impact', 'breath', 'rain', 'dread'] as const
type Clip = (typeof clips)[number]
type Loop = 'rain' | 'dread'

export class Recordings {
  private buffers = new Map<Clip, AudioBuffer>()
  private lastStep = { shoes: -1, boots: -1 }
  private loops = new Map<Loop, { source: AudioBufferSourceNode; gain: GainNode }>()
  private nextMix = 0
  private nextKeys = 0

  constructor(private ctx: AudioContext) {
    // Never delay input or replay a late download out of sync with a footfall.
    for (const name of clips) void this.load(name)
  }

  private async load(name: Clip) {
    const ext = name === 'dread' || name === 'rain' ? 'mp3' : 'wav'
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

  step(bus: AudioNode, heavy: boolean, strength: number) {
    const clip = heavy ? 'boots' : 'shoes'
    // Each 400 ms slot holds one footfall with a short fade to silence.
    const previous = this.lastStep[clip]
    const index = (previous + 1 + Math.floor(Math.random() * (previous < 0 ? 6 : 5))) % 6
    this.lastStep[clip] = index
    const level = heavy ? 0.69 : strength < 1 ? 0.063 : strength >= 4 ? 0.52 : 0.34
    const rate = (heavy ? 0.85 : strength >= 4 ? 1.075 : 0.975) + 0.073 * Math.random()
    const played = this.play(clip, bus, level, rate, 0.4 * index + 0.022, 0.378)
    if (heavy && this.ctx.currentTime > this.nextKeys) {
      this.play('keys', bus, 0.095, 0.94 + 0.12 * Math.random())
      this.nextKeys = this.ctx.currentTime + 1.4 + Math.random() * 1.1
    }
    return played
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
      source.connect(gain).connect(bus)
      source.start()
      channel = { source, gain }
      this.loops.set(name, channel)
    }
    channel.gain.gain.setTargetAtTime(level, this.ctx.currentTime, 0.43)
  }

  scene(ambient: AudioNode, score: AudioNode, nearWindow: number, danger: number) {
    if (this.ctx.currentTime < this.nextMix) return
    this.nextMix = this.ctx.currentTime + 0.1
    this.loop('rain', ambient, 0.113 + nearWindow * 0.098)
    this.loop('dread', score, 0.064 + 0.22 * danger)
  }

  leave() {
    const now = this.ctx.currentTime
    for (const { source, gain } of this.loops.values()) {
      gain.gain.setTargetAtTime(0, now, 0.05)
      source.stop(now + 0.31)
    }
    this.loops.clear()
    this.nextKeys = this.nextMix = 0
  }
}

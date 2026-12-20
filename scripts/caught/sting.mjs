// Deterministic stereo foley for the edit. A sub drop and two detuned, noisy
// glottal pulses through resonators give the scream a rough open vowel.
const rate = 48000
const tau = Math.PI * 2
function resonator(center, width) {
  const r = Math.exp((-Math.PI * width) / rate),
    k = 2 * r * Math.cos((tau * center) / rate)
  let last = 0,
    prev = 0
  return (x) => {
    const y = k * last - r * r * prev + (1 - r) * x
    prev = last
    last = y
    return y
  }
}
function throat() {
  const low = resonator(740, 130),
    mid = resonator(1210, 170),
    high = resonator(2640, 280)
  let phase = 0
  return (hz, air) => {
    phase = (phase + hz / rate) % 1
    const buzz = 2 * phase - 1 + 0.53 * air
    return 0.9 * low(buzz) + mid(buzz) + 0.55 * high(buzz)
  }
}
export function synthesize(duration, hit) {
  const samples = new Float32Array(Math.round(rate * duration) * 2)
  let seed = 17
  const random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2147483648 - 1
  const main = throat(),
    shadow = throat(),
    swish = resonator(410, 560)
  for (let i = 0; i < samples.length / 2; i++) {
    const t = i / rate - hit
    const push = swish(random()) * Math.exp(-Math.abs(t) * 16)
    if (t < 0) {
      samples[i * 2] = samples[i * 2 + 1] = 0.46 * push
      continue
    }
    const vocal = Math.max(0, t - 0.072)
    const f =
      181 + 141 * (1 - Math.exp(-vocal * 23)) - 138 * vocal + 11 * Math.sin(vocal * 57) + random() * 19
    const env = Math.min(1, vocal * 22) * Math.max(0, Math.min(1, (0.94 - vocal) * 5))
    const a = main(f, random()),
      b = shadow(f * 0.516, random())
    const roar = env * Math.tanh(3 * (a + 0.85 * b)) * (0.84 + 0.16 * Math.sin(vocal * 132))
    const slam = Math.sin(tau * (46 * t + 3.5 * (1 - Math.exp(-t * 30)))) * Math.exp(-t * 5)
    const end = t - 0.75
    const tail = end > 0 ? Math.sin(tau * (39 * end + 2 * (1 - Math.exp(-end * 56)))) * Math.exp(-end * 6) : 0
    for (let ch = 0; ch < 2; ch++) {
      const index = i * 2 + ch
      const echo = samples[index - (ch ? 6816 : 5088)] || 0
      samples[index] = 0.34 * push + 0.52 * slam + 0.48 * tail + 0.46 * roar + 0.19 * echo
    }
  }
  return Buffer.from(samples.buffer)
}

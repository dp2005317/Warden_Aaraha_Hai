// Recut the supplied intro, the original in-engine chase and the two escape
// plates. No game server or GPU is required to rebuild the release files.
import { execFileSync } from 'node:child_process'
import { mkdtempSync, rmSync, writeFileSync, mkdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, dirname } from 'node:path'

const ffmpeg = process.env.FFMPEG || 'ffmpeg'
const run = (...args) => execFileSync(ffmpeg, ['-loglevel', 'error', '-y', ...args], { maxBuffer: 12000000 })
const movie = process.argv[2] || 'client/public/videos/escape.mp4'
if (!/\.mp4$/i.test(movie)) throw Error('Expected an MP4 output path')
const name = movie.slice(0, -4)
const src = 'scripts/escape/'
const intro = 'client/public/videos/intro.mp4'
const rate = 48000,
  fps = 30,
  frames = 156
const work = mkdtempSync(join(tmpdir(), 'block-c-cut-'))
mkdirSync(dirname(movie), { recursive: true })

// All edit points are frame numbers on the same clock as the audio.
const torch = 20,
  lock = 39,
  glance = 62,
  gate = 75,
  rain = 113
const time = (f) => f / fps
const file = (key) => join(work, key)
function mix() {
  const stereo = new Float32Array((2 * frames * rate) / fps)
  // Render only the needed fragment. Trim before changing the playback rate.
  function cue(clip, at, level, offset = 0, len = 1, pan = 0, speed = 1, cutoff = 14000) {
    const bytes = run(
      '-ss',
      String(offset),
      '-i',
      clip === intro ? clip : 'client/public/audio/' + clip,
      '-vn',
      '-t',
      String(len),
      '-af',
      `aresample=${rate},asetrate=${Math.round(rate * speed)},aresample=${rate},lowpass=f=${cutoff}`,
      '-ac',
      '2',
      '-f',
      'f32le',
      'pipe:1',
    )
    const samples = new Float32Array(bytes.buffer, bytes.byteOffset, bytes.length / 4)
    const first = Math.round(rate * at)
    for (let j = 0; j < samples.length / 2 && first + j < stereo.length / 2; j++) {
      const gain = level * Math.min(1, j / 300, (samples.length / 2 - j) / 1800)
      stereo[2 * (first + j)] += samples[j * 2] * gain * Math.sqrt(1 - pan)
      stereo[2 * (first + j) + 1] += samples[j * 2 + 1] * gain * Math.sqrt(1 + pan)
    }
  }
  cue('rain.mp3', 0, 0.21, 12, 5.2, 0, 1, 2900)
  cue(intro, 0, 0.41, 49.06, time(gate) + 0.12)
  cue('pant.wav', 0.15, 0.23, 4.04, 1.34, 0.1)
  for (const [j, t] of [0.04, 0.3, 0.58, 2.54, 2.82, 3.1, 3.4, 3.67, 3.94, 4.27, 4.58].entries()) {
    cue('shoes.wav', t, j > 7 ? 0.23 : 0.66, (j % 6) * 0.4 + 0.02, 0.31, -0.24, 1.09)
    cue('shoes.wav', t + 0.12, j > 7 ? 0.14 : 0.35, ((j + 3) % 6) * 0.4 + 0.02, 0.3, 0.32, 1.16)
  }
  cue('boots.wav', time(torch), 0.65, 0.4, 0.43, 0.12, 0.9)
  cue('boots.wav', 1.13, 0.51, 1.2, 0.45, 0.13, 0.89)
  cue('keys.wav', time(lock) - 0.04, 0.29, 0, 0.68, 0.22, 0.91, 3550)
  cue('latch.wav', 1.72, 0.93, 0.03, 0.54, 0.28)
  cue('heart.wav', time(glance), 0.46, 0, 0.54)
  cue('creak.wav', time(gate) - 0.1, 0.44, 0, 1, 0.14, 0.93)
  cue('pant.wav', time(gate), 0.28, 6, 2.45, -0.07)
  cue('rain.mp3', 3.42, 0.64, 7.2, 1.78, 0)
  cue('impact.wav', time(rain) - 0.05, 0.47, 0, 1.46, 0, 0.83, 1300)
  cue('latch.wav', time(rain), 0.84, 0, 0.86, -0.14, 0.84)
  for (let i = 0; i < stereo.length; i++)
    stereo[i] = Math.tanh(stereo[i]) * 0.92 * Math.min(1, (stereo.length - i) / (rate * 0.42))
  writeFileSync(file('mix.f32'), Buffer.from(stereo.buffer))
}

// A moving rain layer in front of the gate and courtyard. Depth changes
// speed, shutter streak length and focus. The stills remain photographs.
function weather() {
  const w = 960,
    h = 402
  const stream = Buffer.alloc(w * h * frames)
  let seed = 207
  const random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296
  for (let k = 0; k < 980; k++) {
    const x = random() * w,
      y = random() * h,
      depth = random() ** 3
    const speed = 13 + depth * 61,
      wind = 0.1 + random() * 0.1,
      span = Math.round(speed * 0.43)
    const gain = 12 + random() * 56
    for (let f = lock; f < frames; f++) {
      if (f >= glance && f < rain) continue
      if (f < rain && k > 230) continue
      const u = (x + wind * f * speed) % w,
        v = (y + f * speed) % h
      for (let j = 0; j < span; j++) {
        const a = u + j * wind,
          b = (Math.floor(v) + j) % h,
          px = Math.floor(a) % w
        const intensity = gain * Math.min(1, j / 4, (span - j) / 4) * (f < rain ? 0.56 : 1)
        const idx = (f * h + b) * w + px
        const fraction = a - Math.floor(a)
        stream[idx] = Math.min(255, stream[idx] + intensity * (1 - fraction))
        if (px < w - 1) stream[idx + 1] = Math.min(255, stream[idx + 1] + intensity * fraction)
      }
    }
  }
  writeFileSync(file('rain.raw'), stream)
}
try {
  mix()
  weather()
  const shot = (input, from, to, filters) =>
    `[${input}:v]fps=30,trim=end_frame=${to - from},setpts=PTS-STARTPTS,${filters},setsar=1,format=yuv420p[s${from}]`
  const introGrade = 'crop=1600:668:0:116,scale=1920:804:flags=lanczos'
  const chaseGrade =
    'eq=contrast=1.09:brightness=-0.045:saturation=0.86,colorbalance=rs=-0.015:bs=0.024:gm=0.02'
  const photo = 'scale=1920:804:flags=lanczos,eq=saturation=0.91:brightness=-0.019'
  const edit = [
    shot(0, 0, torch, 'crop=1920:804:0:180,' + chaseGrade),
    shot(1, torch, lock, introGrade),
    shot(2, lock, glance, photo),
    shot(3, glance, gate, introGrade),
    shot(4, gate, rain, 'crop=1920:804:0:116,' + chaseGrade),
    shot(5, rain, frames, photo),
    [0, torch, lock, glance, gate, rain].map((f) => '[s' + f + ']').join('') +
      'concat=n=6:v=1:a=0,fps=30,format=gbrp[film]',
    '[6:v]gblur=sigma=0.56,scale=1920:804,format=gbrp[drops]',
    `[film][drops]blend=all_mode=screen:shortest=1,format=yuv420p,eq=brightness='if(between(n,${rain},${rain + 6}),0.21*exp(-(n-${rain})*0.67),0)':eval=frame,fade=in:s=0:n=3,fade=out:s=148:n=7,pad=1920:1080:0:138:black[v]`,
  ].join(';')
  const output = ['-pix_fmt', 'yuv420p', '-c:v', 'libx264', '-preset', 'medium', '-movflags', '+faststart']
  run(
    '-ss',
    '0.166667',
    '-i',
    src + 'chase.mp4',
    '-ss',
    '6.43',
    '-i',
    intro,
    '-loop',
    '1',
    '-framerate',
    '30',
    '-i',
    src + 'lock.png',
    '-ss',
    '50.98',
    '-i',
    intro,
    '-ss',
    '3.416667',
    '-i',
    src + 'chase.mp4',
    '-loop',
    '1',
    '-framerate',
    '30',
    '-i',
    src + 'courtyard.png',
    '-f',
    'rawvideo',
    '-pixel_format',
    'gray',
    '-video_size',
    '960x402',
    '-framerate',
    '30',
    '-i',
    file('rain.raw'),
    '-f',
    'f32le',
    '-ar',
    String(rate),
    '-ac',
    '2',
    '-i',
    file('mix.f32'),
    '-filter_complex',
    edit,
    '-map',
    '[v]',
    '-map',
    '7:a',
    ...output,
    '-crf',
    '18',
    '-c:a',
    'aac',
    '-b:a',
    '192k',
    '-af',
    'volume=2.5dB',
    '-t',
    String(time(frames)),
    movie,
  )
  run(
    '-i',
    movie,
    '-vf',
    'scale=1280:720:flags=lanczos',
    ...output,
    '-crf',
    '21',
    '-c:a',
    'copy',
    name + '-mobile.mp4',
  )
  run('-i', src + 'courtyard.png', '-frames:v', '1', '-q:v', '2', name + '.jpg')
} finally {
  rmSync(work, { recursive: true, force: true })
}

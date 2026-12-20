// Offline edit. Run at the workspace root with FFmpeg (libx264) on PATH or set FFMPEG.
import { execFileSync } from 'node:child_process'
import { synthesize } from './caught/sting.mjs'

const fps = 30
// The face snaps into the light at frame 11. Cut the picture before the sub tail.
const attack = 11
const frames = 48
const time = frames / fps
const ffmpeg = process.env.FFMPEG || 'ffmpeg'
const output = process.argv[2] || 'client/public/videos/caught.mp4'
const master = output.replace(/\.mp4$/, '-4k.mp4')
if (output === master) throw Error('Specify an .mp4 output')
const art = 'scripts/caught/'
const args = [
  '-hide_banner',
  '-loglevel',
  'error',
  '-y',
  '-i',
  art + 'poses.png',
  '-i',
  art + 'scream.png',
  '-f',
  'f32le',
  '-ar',
  '48000',
  '-ac',
  '2',
  '-i',
  'pipe:0',
  '-i',
  'client/public/audio/breath.wav',
  '-i',
  'client/public/audio/impact.wav',
  '-i',
  'client/public/audio/creak.wav',
  '-i',
  art + 'grab.png',
]
const filters = []
const shots = []
let cursor = 0
// A cut on each change of expression. Use the full resolution insert for the sustained scream.
// Camera roll and displacement decay together as the player's head recoils.
function cut(source, length, zoom, roll, dx, dy, grade) {
  const label = 'shot' + shots.length
  filters.push(
    source +
      ',format=yuv444p,scale=3840:2160:flags=lanczos,setsar=1,' +
      "zoompan=z='" +
      zoom +
      "':x='iw/2-iw/zoom/2+(" +
      dx +
      ")*iw':y='ih/2-ih/zoom/2+(" +
      dy +
      ")*ih':" +
      'fps=' +
      fps +
      ':s=3456x1944:d=' +
      length +
      ',trim=end_frame=' +
      length +
      ',setpts=PTS-STARTPTS,' +
      "rotate='" +
      roll +
      "',crop=3200:1800," +
      grade +
      ',format=yuv420p[' +
      label +
      ']',
  )
  cursor += length
  shots.push('[' + label + ']')
}
const panel = (index) => '[0:v]crop=580:326:0:' + index * 326
cut(
  panel(0),
  attack,
  '1.015+0.001*on',
  '0.005*sin(n/4)',
  0,
  0,
  'eq=brightness=-0.018:contrast=1.08,fade=in:nb_frames=3,fade=out:start_frame=7:nb_frames=2',
)
cut(panel(1), 3, '1.01+0.044*on', '-0.025+0.018*n', 0, 0, 'eq=contrast=1.06')
cut(panel(2), 2, '1.09+0.08*on', '0.032-0.055*n', 0, 0, 'eq=contrast=1.04')
cut(
  '[1:v]crop=1664:936',
  15,
  '1.03+0.1*exp(-on/4)+0.008*on',
  '0.038*sin(1.65*n+0.85)*exp(-n/7)-0.002*n',
  '0.025*sin(2.14*on)*exp(-on/7)',
  '0.028*cos(1.39*on)*exp(-on/6)-0.0018*on',
  "eq=contrast=1.045:brightness='0.07*exp(-n/2)':eval=frame:saturation=1.04",
)
cut(
  '[6:v]crop=1664:936',
  frames - cursor,
  '1.02+0.012*on+0.006*on*on',
  '0.045*cos(n*0.52)',
  '0.0024*on*on',
  '-0.004*on',
  "eq=contrast=1.05,gblur=sigma=3:enable='gte(n,7)',fade=out:start_frame=8:nb_frames=2",
)
filters.push(
  shots.join('') + 'concat=n=' + shots.length + ':v=1:a=0,setsar=1,split[large][small]',
  '[large]scale=3840:2160:flags=lanczos,unsharp=5:5:0.42[uhd]',
  '[small]scale=1920:1080:flags=lanczos,unsharp=5:5:0.42[hd]',
)

const delay = Math.round((attack * 1000) / fps)
filters.push(
  '[3:a]atrim=end=0.32,afade=out:st=0.21:d=0.1,volume=0.32[breath]',
  '[4:a]asetrate=27400,aresample=48000,volume=0.7,adelay=' + delay + '[slam]',
  '[5:a]asetrate=46000,aresample=48000,highpass=f=470,volume=0.23,adelay=483[metal]',
  '[2:a][breath][slam][metal]amix=inputs=4:duration=first:normalize=0,highpass=f=30,alimiter=limit=0.79:level=false:attack=2:release=75,volume=0.66,afade=out:st=1.38:d=0.21,asplit[s1][s2]',
)
args.push('-filter_complex', filters.join(';'))
for (const [path, video, audio] of [
  [output, 'hd', 's1'],
  [master, 'uhd', 's2'],
]) {
  args.push(
    '-map',
    '[' + video + ']',
    '-map',
    '[' + audio + ']',
    '-c:v',
    'libx264',
    '-crf',
    '18',
    '-preset',
    'medium',
    '-threads',
    '4',
    '-pix_fmt',
    'yuv420p',
    '-c:a',
    'aac',
    '-b:a',
    '192k',
    '-movflags',
    '+faststart',
    path,
  )
}
execFileSync(ffmpeg, args, { input: synthesize(time, attack / fps), stdio: ['pipe', 'inherit', 'inherit'] })

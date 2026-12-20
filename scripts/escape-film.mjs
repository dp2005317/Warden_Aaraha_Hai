// Offline 3D cutscene. Start the Vite game server first. PREVIEW=1 makes a contact sheet's worth of stills.
import { chromium } from 'playwright'
import { mkdirSync, writeFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { join } from 'node:path'
const preview = !!process.env.PREVIEW
const frames = process.env.FRAMES || '/tmp/warden-film'
mkdirSync(frames, { recursive: true })
const fps = 30,
  count = 156
const ffmpeg = process.env.FFMPEG || 'ffmpeg'
if (!process.env.REUSE) {
  const browser = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-swiftshader'] })
  try {
    const page = await browser.newPage({ viewport: { width: 960, height: 540 } })
    page.on('console', (m) => {
      if (m.type() === 'error') console.error(m.text().slice(-700))
    })
    await page.goto(process.env.TEST_SERVER || 'http://127.0.0.1:5186/')
    await page.evaluate(
      async ({ preview, fps }) => {
        const { models, preload } = await import('/src/game/assets.ts')
        const { solve } = await import('/src/game/animation/TwoBone.ts')
        const { Actor } = await import('/src/game/actors.ts')
        const { buildWing } = await import('/src/game/Wing.ts')
        const { finishSurfaces } = await import('/src/game/graphics/Surfaces.ts')
        const { glare } = await import('/src/game/graphics/Atmosphere.ts')
        const { useSettings } = await import('/src/stores/settings.ts')
        const T = await import(
          performance.getEntriesByType('resource').find((r) => r.name.includes('/deps/three.js')).name
        )
        const renderer = new T.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true })
        useSettings.setState({ textures: 0 })
        await preload(renderer)
        const width = preview ? 960 : 1920,
          height = (width * 9) / 16
        renderer.setSize(width, height)
        renderer.shadowMap.enabled = true
        renderer.shadowMap.type = T.PCFSoftShadowMap
        const scene = new T.Scene(),
          camera = new T.PerspectiveCamera(47, 16 / 9, 0.045, 36)
        const env = models.complete_hostel.scene.clone(),
          g = new T.Group()
        scene.add(g)
        g.add(env)
        const wing = buildWing(env, g)
        finishSurfaces(env)
        scene.fog = new T.FogExp2(0x192631, 0.108)
        const doors = Array(9).fill(0)
        g.traverse((o) => {
          if (o.isPointLight) o.intensity = 0
          if (o.isMesh && o.material.isMeshStandardMaterial) {
            o.receiveShadow = true
            if (o.material.name === 'glow') o.material.emissiveIntensity = 2
          }
        })
        const lamp = (x, y, z, color, power, radius) => {
          const l = new T.PointLight(color, power, radius)
          l.position.set(x, y, z)
          scene.add(l)
          return l
        }
        const ambient = new T.HemisphereLight(0xacd4f0, 0x88695f, 0.62)
        scene.add(ambient)
        lamp(-5, 2.39, 0.49, 0xff3918, 6, 4)
        lamp(-1.28, 2.59, 0.44, 0xff2914, 8, 4.35)
        lamp(1.96, 3.02, 1.54, 0xa6dde7, 8, 5)
        lamp(4.88, 2.27, 0.51, 0xff4120, 6, 4.26)
        const rim = lamp(6.88, 1.83, 1.6, 0xb4edff, 6, 6)
        const track = lamp(0, 2.44, 2.62, 0xfce2c2, 3.8, 4)
        const back = lamp(0, 1.53, 1.04, 0xff6631, 4.5, 3.8)
        const key = new T.SpotLight(0xb5daf9, 29, 9, 1.03, 0.77, 1.68)
        key.castShadow = true
        key.shadow.mapSize.set(2048, 2048)
        key.shadow.normalBias = 0.012
        key.shadow.bias = -0.00025
        key.shadow.camera.near = 0.08
        scene.add(key, key.target)
        const flare = glare(1.42, 0.48)
        flare.position.set(7.18, 1.59, 1.58)
        scene.add(flare)
        const canvas = document.createElement('canvas')
        canvas.width = canvas.height = 128
        const ctx = canvas.getContext('2d')
        const falloff = ctx.createRadialGradient(64, 64, 0, 64, 64, 64)
        falloff.addColorStop(0, '#000c')
        falloff.addColorStop(1, '#0000')
        ctx.fillStyle = falloff
        ctx.fillRect(0, 0, 128, 128)
        const shade = new T.MeshBasicMaterial({
          map: new T.CanvasTexture(canvas),
          depthWrite: false,
          transparent: true,
        })
        const cast = [0, 1, 2].map((skin, i) => {
          const p = {
            id: 'actor-' + i,
            skin,
            online: true,
            x: 0,
            y: 0.008,
            z: 1.57,
            warden: i === 2,
            flash: i === 2,
            gait: 0,
            stamina: 14,
            yaw: -Math.PI / 2,
            pitch: 0,
            crouch: false,
            vx: 3.5,
            vz: 0,
            action: '',
            actionAt: 0,
          }
          const actor = new Actor(p, true)
          scene.add(actor.root)
          actor.root.traverse((o) => {
            if (o.isMesh) o.castShadow = o.receiveShadow = true
          })
          const shadow = new T.Mesh(new T.PlaneGeometry(1.85, 0.86), shade)
          shadow.rotation.x = -Math.PI / 2
          scene.add(shadow)
          return { actor, p, shadow }
        })
        const cone = new T.SpotLight(0xffb575, 14, 10, 0.38, 0.8)
        const beam = glare(0.66, 0.72)
        scene.add(cone, cone.target, beam)
        const target = new T.WebGLRenderTarget(width, height, {
          type: T.HalfFloatType,
          samples: preview ? 0 : 4,
        })
        const post = new T.Scene(),
          lens = new T.OrthographicCamera(-1, 1, 1, -1, 0, 1)
        const uniforms = { image: { value: target.texture }, time: { value: 0 }, gate: { value: 0 } }
        const mat = new T.ShaderMaterial({
          uniforms,
          vertexShader: `
      varying vec2 st;
      void main(){st=uv;gl_Position=vec4(position.xy,0.,1.);}`,
          fragmentShader: `
      varying vec2 st;
      uniform sampler2D image;
      uniform float time,gate;
      void main(){
        vec2 q=st-.5;
        vec3 c=texture2D(image,st).rgb;
        vec3 bloom=vec3(0.);
        for(int i=0;i<18;i++){
          float a=float(i)*2.39996;
          vec2 d=vec2(cos(a),sin(a))*vec2(.0017,.0032)*(1.+float(i));
          bloom+=max(vec3(0.),texture2D(image,st+d).rgb-.75);
        }
        c+=min(bloom*.006,vec3(.55));
        c*=.89*(1.-.82*dot(q,q));
        c+=vec3(.002,.005,.008);
        c=c*(2.51*c+.03)/(c*(2.43*c+.59)+.14);
        c=pow(max(c,vec3(0.)),vec3(.47));
        c=mix(vec3(dot(c,vec3(.24,.68,.08))),c,.85);
        c+=(fract(sin(dot(gl_FragCoord.xy+time,vec2(12.9898,78.233)))*43758.54)-.5)*.028;
        c=mix(c,vec3(.86,.95,1.),smoothstep(4.61,4.93,time));
        c*=smoothstep(.0,.13,time)*(1.-smoothstep(4.94,5.17,time));
        c*=step(abs(q.y),.426);
        gl_FragColor=vec4(c,1.);
      }`,
        })
        post.add(new T.Mesh(new T.PlaneGeometry(2, 2), mat))
        let previous = -20
        window.renderFrame = (n) => {
          const dt = 1 / fps,
            smooth = T.MathUtils.smoothstep
          for (let i = previous + 1; i <= n; i++) {
            const t = i * dt
            // 11.86 m run. A short speed ramp stretches the last push into the rain.
            const travel = 3.1 * Math.min(t, 2.78) + 2.04 * Math.max(0, t - 2.78)
            const x = -4.86 + travel
            const opening = smooth(t, 3.09, 3.78)
            wing.frame(t, true, opening > 0, doors, x, 1.57, opening)
            rim.intensity = 3 + opening * 11
            flare.material.uniforms.strength.value = opening * (0.18 + smooth(t, 4, 4.79) * 0.42)
            key.intensity = 22 - 14 * smooth(t, 2.76, 3.26)
            track.intensity = 3.2 - 2 * smooth(t, 2.7, 3.1)
            back.intensity = t < 2.72 ? 2.4 : 1.4
            key.position.set(x + 0.8, 3.13, 2.18)
            key.target.position.set(x - 0.19, 0.25, 1.25)
            track.position.x = x + 1.64
            back.position.x = x - 1.91
            for (const [j, { p, actor, shadow }] of cast.entries()) {
              p.x = x - [0, 0.73, 3.16][j]
              p.z = [1.25, 2.06, 1.56][j] + 0.045 * Math.sin(t * 4 + j)
              p.vx = j === 2 ? 2.3 : 3.1
              p.pitch = -0.058 + 0.033 * Math.sin(t * 6 + j)
              p.yaw = -Math.PI / 2 + 0.05 * Math.sin(t * 4 + j)
              p.gait = (travel / (j === 2 ? 1.54 : 1.88) + 0.34 * j + 2) % 1
              actor.frame(p, (10 + t) * 1000, dt, -1, [], doors, false, false, 0.83, true)
              if (j !== 2) {
                // Keep the elbow bent and drive the hand opposite the landing foot.
                actor.holding.sockets.forEach((wrist, k) => {
                  const sign = k ? -1 : 1
                  const phase = sign * Math.cos(p.gait * 2 * Math.PI)
                  const shoulder = wrist.parent.parent.getWorldPosition(new T.Vector3())
                  const aim = shoulder
                    .clone()
                    .add(
                      new T.Vector3(
                        0.165 + 0.229 * phase,
                        -0.268 + 0.245 * phase,
                        sign * (0.02 - 0.082 * phase),
                      ),
                    )
                  solve(wrist, aim, new T.Vector3(-1, -0.96, sign * 0.19))
                  const hand = actor.holding.hands[k]
                  hand.mesh.position.copy(wrist.getWorldPosition(new T.Vector3()))
                  const forearm = wrist.parent
                    .getWorldPosition(new T.Vector3())
                    .sub(hand.mesh.position)
                    .normalize()
                  hand.mesh.quaternion.setFromUnitVectors(new T.Vector3(0, 0, 1), forearm)
                  hand.mesh.rotateZ(sign * 0.22)
                  hand.forearm.quaternion.identity()
                  hand.pose(0.94, false, -1)
                })
              }
              actor.root.visible = p.x < 7.38 && p.x > -7.1
              shadow.position.set(p.x - 0.04, 0.012, p.z)
              shadow.visible = actor.root.visible
              if (j === 2) {
                beam.position.copy(actor.holding.torch.position)
                beam.position.x += 0.13
                cone.position.copy(beam.position)
                cone.target.position.set(p.x + 3, 0.27, 1.84 + Math.sin(t * 4) * 0.67)
              }
            }
            const beat = Math.sin((2 * Math.PI * travel) / 0.94)
            if (t < 1.03) {
              camera.fov = 44
              camera.position.set(x + 0.76, 0.195 + 0.022 * beat, 2.83)
              camera.lookAt(x - 0.025, 0.37 + 0.14 * t, 1.25)
            } else if (t < 2.72) {
              const u = (t - 1.03) / 1.69
              camera.fov = 45 - 10 * u
              camera.position.set(x + 2.21 - 0.46 * u, 1.2 + 0.22 * u + 0.038 * beat, 1.04 + 0.93 * u)
              camera.lookAt(x - 0.09, 1.31 + 0.17 * u, 1.51)
            } else {
              const u = Math.max(0, (t - 2.72) / 2.4)
              camera.fov = 56 + u * 5
              camera.position.set(
                x - 2.68 + 0.54 * u,
                1.18 - 0.56 * Math.sin(u * 2.5) + 0.019 * beat,
                1.12 + 0.54 * u,
              )
              camera.lookAt(7.3, 1.12 + 0.14 * u, 1.57)
              cast[2].actor.root.visible = false
              cast[2].shadow.visible = false
            }
            camera.rotateZ(0.012 * Math.sin(t * 5.2) + 0.007 * beat)
            camera.updateProjectionMatrix()
            uniforms.time.value = t
            uniforms.gate.value = opening
          }
          previous = n
          renderer.setRenderTarget(target)
          renderer.render(scene, camera)
          renderer.setRenderTarget(null)
          renderer.render(post, lens)
          return renderer.domElement.toDataURL('image/jpeg', 0.975).split(',')[1]
        }
      },
      { preview, fps },
    )
    for (const n of preview
      ? [9, 24, 37, 62, 78, 86, 102, 117, 131, 142]
      : Array.from({ length: count }, (_, i) => i)) {
      const data = await page.evaluate((i) => window.renderFrame(i), n)
      writeFileSync(join(frames, String(n).padStart(3, '0') + '.jpg'), Buffer.from(data, 'base64'))
      if (preview || n % 30 === 0) console.log('Frame', n)
    }
  } finally {
    await browser.close()
  }
}

if (!preview) {
  const rate = 48000,
    duration = count / fps,
    track = new Float32Array(Math.round(rate * duration) * 2)
  const cache = new Map()
  function cue(name, at, gain, pan = 0, start = 0, length = duration, pitch = 1) {
    if (!cache.has(name)) {
      const bytes = execFileSync(
        ffmpeg,
        [
          '-loglevel',
          'error',
          '-i',
          'client/public/audio/' + name,
          '-t',
          '12',
          '-f',
          'f32le',
          '-ar',
          String(rate),
          '-ac',
          '1',
          'pipe:1',
        ],
        { maxBuffer: 5000000 },
      )
      cache.set(name, new Float32Array(bytes.buffer, bytes.byteOffset, bytes.byteLength / 4))
    }
    const sample = cache.get(name)
    for (let i = 0; i < length * rate; i++) {
      const a = Math.floor(at * rate + i) * 2,
        k = Math.floor(start * rate + i * pitch)
      if (k >= sample.length || a >= track.length) break
      const taper = Math.min(1, i / 192, (length * rate - i) / 1200)
      const v = sample[k] * gain * taper
      track[a] += v * Math.sqrt(1 - pan)
      track[a + 1] += v * Math.sqrt(1 + pan)
    }
  }
  cue('rain.mp3', 0, 0.26)
  cue('rain.mp3', 3.55, 0.35, 0.19, 2.15, 1.65)
  cue('pursuit.mp3', 0, 0.41, 0, 3)
  cue('pant.wav', 0.93, 0.33, 0.1, 4, 2)
  cue('keys.wav', 0.08, 0.27, -0.25)
  cue('keys.wav', 3.0, 0.55, 0.24)
  cue('latch.wav', 3.15, 0.7)
  cue('creak.wav', 3.2, 0.33, -0.15, 0, 1, 0.8)
  cue('impact.wav', 4.65, 0.23, 0, 0, 0.5, 0.72)
  for (let i = 0; i < 15; i++) {
    const at = 0.09 + i * 0.303 + Math.max(i - 9, 0) * 0.15
    cue('shoes.wav', at, 0.68 - i * 0.019, 0.21, 0.4 * ((i * 5) % 6) + 0.018, 0.28, 1.15)
    cue('shoes.wav', at + 0.108, 0.28, -0.34, 0.4 * ((i + 2) % 6) + 0.018, 0.28, 1.02)
    if (i < 9) cue('boots.wav', at + 0.196, 0.22, 0.05, 0.4 * ((i + 1) % 6), 0.34, 0.84)
  }
  for (let i = 0; i < track.length; i++) {
    const t = i / (rate * 2)
    const pulse =
      Math.sin(2 * Math.PI * (51 * t + 3 * t * t)) * 0.053 * Math.min(1, t * 3) * Math.max(0, 1 - t / 4.7)
    track[i] = Math.tanh(track[i] + pulse) * Math.min(1, (duration - t) * 3.2) * 0.92
  }
  execFileSync(
    ffmpeg,
    [
      '-hide_banner',
      '-loglevel',
      'error',
      '-y',
      '-framerate',
      String(fps),
      '-i',
      join(frames, '%03d.jpg'),
      '-f',
      'f32le',
      '-ar',
      String(rate),
      '-ac',
      '2',
      '-i',
      'pipe:0',
      '-vf',
      'tmix=frames=2:weights=1 0.17,format=yuv420p',
      '-c:v',
      'libx264',
      '-preset',
      'medium',
      '-crf',
      '22',
      '-c:a',
      'aac',
      '-b:a',
      '160k',
      '-movflags',
      '+faststart',
      '-t',
      String(duration),
      process.argv[2] || 'client/public/videos/escape.mp4',
    ],
    { input: Buffer.from(track.buffer), stdio: ['pipe', 'inherit', 'inherit'] },
  )
  const movie = process.argv[2] || 'client/public/videos/escape.mp4'
  execFileSync(ffmpeg, [
    '-loglevel',
    'error',
    '-y',
    '-i',
    movie,
    '-vf',
    'scale=1280:720:flags=lanczos',
    '-c:v',
    'libx264',
    '-crf',
    '23',
    '-c:a',
    'copy',
    '-movflags',
    '+faststart',
    movie.replace(/\.mp4$/, '-mobile.mp4'),
  ])
  execFileSync(ffmpeg, [
    '-loglevel',
    'error',
    '-y',
    '-ss',
    '3.87',
    '-i',
    movie,
    '-frames:v',
    '1',
    '-q:v',
    '2',
    movie.replace(/\.mp4$/, '.jpg'),
  ])
}

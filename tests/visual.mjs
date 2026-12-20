import { chromium } from 'playwright'
import { mkdirSync, writeFileSync } from 'node:fs'
const directory = process.env.CAPTURES || 'review'
mkdirSync(directory, { recursive: true })
const browser = await chromium.launch({
  channel: 'chrome',
  headless: true,
  args: ['--enable-unsafe-swiftshader'],
})
const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } })
// Track immutable WebGL texture allocations by internal format, including mip levels.
// Excludes renderbuffers, driver overhead and allocations outside texStorage2D/3D.
await page.addInitScript(() => {
  const G = WebGL2RenderingContext.prototype
  const sizes = new Map()
  window.textureSizes = sizes
  for (const method of ['texStorage2D', 'texStorage3D', 'deleteTexture']) {
    const original = G[method]
    G[method] = function (...args) {
      if (method === 'deleteTexture') sizes.delete(args[0])
      else {
        let [target, levels, format, w, h, d = 1] = args
        const cube = target === G.TEXTURE_CUBE_MAP
        const bound = this.getParameter(
          cube
            ? G.TEXTURE_BINDING_CUBE_MAP
            : target === G.TEXTURE_2D_ARRAY
              ? G.TEXTURE_BINDING_2D_ARRAY
              : target === G.TEXTURE_3D
                ? G.TEXTURE_BINDING_3D
                : G.TEXTURE_BINDING_2D,
        )
        const bpp = {
          [G.RGBA8]: 4,
          [G.SRGB8_ALPHA8]: 4,
          [G.RGBA16F]: 8,
          [G.RGBA32F]: 16,
          [G.DEPTH_COMPONENT24]: 4,
          [G.DEPTH_COMPONENT16]: 2,
          [G.R8]: 1,
          [G.RG8]: 2,
          [G.R16F]: 2,
          [G.RG16F]: 4,
        }[format]
        // BC7 (linear / sRGB) and ASTC 4x4 store 16 bytes per block.
        const block = [0x8e8c, 0x8e8d, 0x93b0, 0x93d0].includes(format)
        let bytes = 0
        for (let j = 0; j < levels; j++) {
          bytes +=
            (block ? 16 * Math.ceil(w / 4) * Math.ceil(h / 4) : w * h * (bpp || 0)) * d * (cube ? 6 : 1)
          w = Math.max(1, w >> 1)
          h = Math.max(1, h >> 1)
        }
        if (bound) sizes.set(bound, { bytes, format, canvas: this.canvas })
      }
      return original.apply(this, args)
    }
  }
})
const errors = []
page.on('pageerror', (e) => {
  console.log(e.message.slice(0, 1000))
  errors.push(e)
})
page.on('console', (m) => {
  if (m.type() === 'error') {
    console.log(m.text().slice(-1200))
    errors.push(m.text())
  }
})
try {
  await page.goto(
    (process.env.TEST_SERVER || 'http://127.0.0.1:5186') +
      '/?profile' +
      (process.env.ONLY === '22' ? '&wardenView' : ''),
  )
  await page.waitForSelector('video')
  await page.keyboard.press('Escape')
  await page.waitForSelector('nav')
  const shot = async (name) => {
    await page.screenshot({ path: directory + '/' + name + '.jpg', quality: 94 })
    console.log(name)
  }
  await page.evaluate(async () => {
    await (
      await import(
        performance.getEntriesByType('resource').find((r) => r.name.includes('/src/game/assets.ts')).name
      )
    ).preload()
  })
  await page.waitForTimeout(1900)
  await shot('15-menu')
  if (process.env.ONLY === 'menu') process.exitCode = 0
  else {
    await page.evaluate(
      async (level) => {
        const get = (src) =>
          import(
            performance.getEntriesByType('resource').find((r) => r.name.includes('/src/' + src + '.ts')).name
          )
        const session = await get('stores/session'),
          settings = await get('stores/settings'),
          controller = await get('game/controller')
        const assets = await get('game/assets')
        settings.change({ ...settings.presets[level], preset: level })
        await assets.preload()
        if (assets.loading.getState().error) throw Error('assets')
        window.rendererInfo = (() => {
          const gl = document.createElement('canvas').getContext('webgl2')
          return gl.getParameter(gl.getExtension('WEBGL_debug_renderer_info').UNMASKED_RENDERER_WEBGL)
        })()
        let previous = [0, 0]
        window.stage = (x, z, yaw = 0, pitch = 0, extra = {}) => {
          const time = Date.now(),
            player = {
              x,
              y: 0,
              z,
              yaw,
              pitch,
              id: 'camera',
              name: 'Camera',
              online: true,
              warden: new URLSearchParams(location.search).has('wardenView'),
              skin: 0,
              vx: 0,
              vz: 0,
              stamina: 100,
              caught: false,
              escaped: false,
              ack: 0,
              crouch: false,
              flash: false,
              action: '',
              actionAt: 0,
              gait: 0.24,
              ...extra.me,
            }
          const cast = [
            player,
            ...['student', 'warden', 'a', 'b', 'c'].map((id, i) => ({
              ...player,
              id,
              skin: id === 'a' || id === 'c' ? 1 : 0,
              warden: i === 1,
              flash: false,
              x: 0,
              z: 1,
              yaw: 0,
              pitch: 0,
              online: !!extra[id],
              ...extra[id],
            })),
          ]
          const items = Array.from({ length: 8 }, (_, id) => ({
            id,
            owner: id === extra.hold ? 'camera' : '',
            state: id === extra.hold ? 'HELD' : 'EXPOSED',
            rot: [0, 0, 0, 1],
            x: [0.99, -0.44, 2.3, -2.2, -3.3, 3.3, 0.46, 0][id],
            y: [0.955, 0.875, 0.026, 0.076, 0.686, 0.746, 0.868, 0.844][id],
            z: [-6.28, -6.12, -2.25, -3.45, -2.65, -2.72, -6.12, -6.12][id],
          }))
          if (extra.shatter) Object.assign(items[5], { brokenAt: time - 1200, x: 0, y: 0.028, z: -3.72 })
          session.frames.splice(0, session.frames.length, {
            time,
            phase: 'playing',
            ends: time + 90000,
            players: cast,
            items,
            doors: Array.from({ length: 9 }, (_, i) => extra.doors?.[i] || 0),
            light: !!extra.light,
            entry: true,
            noise: 0,
            keyOwner: '',
            unlocked: false,
          })
          controller.controls.aim((previous[0] - yaw) / 0.0021, (previous[1] - pitch) / 0.0021)
          previous = [yaw, pitch]
          controller.hud.setState({ third: !!extra.third, side: extra.side ?? 1, inspect: !!extra.inspect })
        }
        window.stage(0, -0.73)
        session.set({ screen: 'game', id: 'camera', thirdPerson: true })
      },
      Number(process.env.LEVEL ?? 2),
    )
    await page.waitForSelector('.world canvas')
    await page.waitForFunction(() => document.querySelector('.world canvas')?.dataset.profile)
    await page.waitForTimeout(1200)
    const stage = async (name, ...args) => {
      if (process.env.ONLY && !process.env.ONLY.split(',').includes(name.split('-')[0])) return
      await page.evaluate((args) => window.stage(...args), args)
      await page.waitForTimeout(820)
      await shot(name)
    }
    await stage('01-night', 0, -0.57, 0, -0.066)
    await stage('02-corridor', -6.6, 1.55, -Math.PI / 2, -0.02, {
      warden: { x: 1.2, z: 1.36, yaw: Math.PI / 2, flash: true, pitch: -0.18 },
    })
    await stage('03-student', -0.66, -5.96, 0.01, -0.086, {
      student: { x: -0.669, z: -6.437, yaw: -3.04 },
      light: true,
    })
    await stage('04-warden', -0.53, -5.89, 0.02, -0.026, {
      warden: { x: -0.54, z: -6.41, yaw: Math.PI - 0.354 },
      light: true,
    })
    await stage('05-hair', 0.28, -3.32, 0.11, 0.19, {
      me: { flash: true },
      student: { x: 0.18, z: -4.55, yaw: 1.56 },
    })
    await stage('06-kettle', -0.34, -4.65, 0, -0.31, { hold: 0, inspect: true })
    await stage('07-phone', 0.1, -2.53, Math.PI, -0.08, { me: { flash: true } })
    await stage('08-crouch', -0.9, -1.99, 1.02, -0.38, {
      light: true,
      student: { x: -2.42, z: -2.94, yaw: 1.7, crouch: true },
    })
    await stage('09-shoulder', 0, -2.42, 0, -0.17, { third: true, hold: 0 })
    await stage('10-locker', -1.98, -4.47, 0.82, -0.22, {
      light: true,
      student: {
        x: -3.29,
        z: -5.38,
        yaw: 0,
        action: 'Open_almirah',
        targetId: 1,
        actionAt: Date.now() - 375,
      },
      doors: { 1: 0.29 },
    })
    await stage('11-crack', 0.66, -1.22, Math.PI - 0.12, 0.01, {
      warden: {
        x: 0.58,
        z: 0.29,
        yaw: 0.035,
        pitch: -0.35,
        flash: true,
        action: 'Peek_through_door',
        actionAt: Date.now() - 555,
      },
      doors: { 0: 0.36 },
    })
    await stage('12-entry', 0.98, -3.14, Math.PI - 0.24, -0.18, {
      warden: { x: 0.26, z: -0.47, yaw: -0.13, flash: true, pitch: -0.24, vz: -1.4 },
      doors: { 0: 0.91 },
    })
    await stage('13-fluorescent', 0, -0.57, 0, -0.066, { light: true })
    await stage('14-inspection', -1.86, -1.05, 0.56, -0.49, {
      light: true,
      warden: { x: -2.1, z: -2.74, yaw: 1.58, flash: true, pitch: -0.87, crouch: true },
    })
    await stage('16-body', 0, -3, 0, -1.44)
    if (process.env.PORTRAITS) {
      // Exercise the seams around the ears and the lens/temple fit under
      // mixed corridor light, with a separate pass down the barrel of the torch.
      await stage('35-patrol', -2.31, 1.56, -Math.PI / 2, -0.14, {
        warden: { x: -1.33, z: 1.46, yaw: 1.92, flash: true, pitch: -0.32 },
      })
      await stage('36-profile', -0.56, -5.47, 0, -0.055, {
        warden: { x: -0.52, z: -6.06, yaw: 1.83 },
        light: true,
      })
      await stage('37-stairs', -4.74, 1.82, -Math.PI / 2, -0.15, {
        student: { x: -4.07, z: 1.82, yaw: 1.06 },
      })
      await stage('38-frames', 0.88, -2.16, 0, -0.078, {
        a: { x: 0.8, z: -2.78, yaw: 2.18 },
        light: true,
      })
      await stage('39-torch', -2.25, 1.52, -Math.PI / 2, -0.1, {
        me: { flash: true },
        warden: { x: -1.36, z: 1.46, yaw: 1.52 },
      })
      await stage('18-glasses', -0.66, -5.96, 0.01, -0.086, {
        a: { x: -0.669, z: -6.437, yaw: -3.04, skin: 1 },
        light: true,
      })
      await stage('19-dual', 0, -2.53, Math.PI, -0.07, { me: { flash: true }, hold: 0 })
      await stage('20-carry', 0, -2.42, 0, -0.12, { hold: 0 })
      await stage('21-idle', 0, -2.42, 0, -0.14)
      if (process.env.ONLY === '22')
        await stage('22-warden', 0, -2.42, 0, -0.14, { me: { warden: true, flash: true } })
      await stage('23-bottle', 0, -2.42, 0, -0.14, { hold: 5 })
      await stage('24-box', 0, -2.42, 0, -0.14, { hold: 2 })
      await stage('26-left', 0, -2.42, 0, -0.17, { third: true, side: -1, hold: 0 })
      await stage('27-hall', -6.6, 1.55, -Math.PI / 2, -0.073, { third: true, me: { flash: true } })
      await stage('28-near', 0, -0.38, Math.PI, -0.09, { hold: 0 })
      await stage('29-crouch', -0.9, -1.99, 1.02, -0.38, {
        me: { crouch: true },
        hold: 0,
        third: true,
        light: true,
      })
      await stage('30-speaker', -0.34, -4.65, 0, -0.31, { hold: 1, inspect: true })
      await stage('31-can', 0, -2.42, 0, -0.12, { hold: 3, inspect: true })
      await stage('32-packet', 0, -2.42, 0, -0.12, { hold: 4, inspect: true })
      await stage('33-charger', 0, -2.42, 0, -0.12, { hold: 6, inspect: true })
      await stage('34-pouch', 0, -2.42, 0, -0.12, { hold: 7, inspect: true })
      await stage('40-shoes', 0, -2.84, 0, -0.88, {
        light: true,
        me: { crouch: true },
        student: { x: -0.24, z: -3.73, yaw: -2.25, crouch: false },
        warden: { x: 0.39, z: -3.73, yaw: 2.57, crouch: false },
      })
      await stage('41-glass', 0, -2.84, 0, -0.9, { light: true, me: { crouch: true }, shatter: true })
      await stage('42-stride', 0, -1.4, 0, -0.31, {
        light: true,
        student: { x: -0.52, z: -3.58, yaw: 1.57, vx: -2, gait: 0.68 },
        warden: { x: 0.65, z: -3.73, yaw: 2.83, vz: 1.3, gait: 0.06 },
      })
      await stage('25-group', 0, -1.24, 0, -0.29, {
        light: true,
        student: { x: -0.93, z: -3.58, yaw: -2.78 },
        warden: { x: 0, z: -4, yaw: 3.1 },
        a: { x: 0.93, z: -3.58, yaw: 2.78, skin: 1 },
      })
    }
    await stage('17-six', 0.12, -0.68, 0, -0.03, {
      a: { x: -2, z: -5.55, skin: 1 },
      b: { x: 0.2, z: -4, skin: 3 },
      c: { x: 1.6, z: -2.2, skin: 4 },
      me: { flash: true },
      warden: { x: 1.66, z: -4.54, yaw: 3.6, flash: true },
      student: { x: -1.56, z: -3.6, yaw: 2.8 },
    })
    await page.waitForTimeout(3800)
    const results = await page.evaluate(async () => {
      const data = [],
        c = document.querySelector('.world canvas')
      for (let i = 0; i < 65; i++) {
        await new Promise(requestAnimationFrame)
        data.push(JSON.parse(c.dataset.profile))
      }
      const allocations = [...window.textureSizes.values()].filter((v) => v.canvas === c)
      return {
        renderer: window.rendererInfo,
        bytes: allocations.reduce((n, t) => n + t.bytes, 0),
        unknownFormats: allocations.filter((t) => !t.bytes).map((t) => t.format),
        data,
      }
    })
    writeFileSync(directory + '/profile.json', JSON.stringify(results, null, 1))
    console.log(results.renderer, results.data.at(-1))
  }
  if (errors.length) throw Error('Rendering errors')
} finally {
  await browser.close()
}

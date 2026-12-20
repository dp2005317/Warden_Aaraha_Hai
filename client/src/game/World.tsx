import { RULES } from '../../../shared/game'
import { lightMaterials } from './graphics/Lighting'
import { Profile } from './graphics/Profile'
import { buildWing } from './Wing'
import { Canvas, useFrame, useThree } from '@react-three/fiber'
import {
  EffectComposer,
  EffectGroup,
  EffectComposerContext,
  Bloom,
  FXAA,
  SSAO,
  Vignette,
  Noise,
  ToneMapping,
  HueSaturation,
} from '@react-three/postprocessing'
import { CopyPass, CopyMaterial, ToneMappingMode, BlendFunction } from 'postprocessing'
import { useContext, useEffect, useMemo, useRef, useState } from 'react'
import * as T from 'three'

import {
  fixed,
  wing as rooms,
  wingIndex,
  hinge,
  visible,
  hingeNames,
  items,
  ray,
  type Box,
} from '../../../shared/scene'
import { look, eye, type Player } from '../../../shared/game'
import { mobile, useSettings } from '../stores/settings'
import { FrameBudget, renderRatio } from './graphics/FrameBudget'
import { latest, serverTime, useSession } from '../stores/session'
import { models } from './assets'
import { glare, rain, reflector } from './graphics/Atmosphere'
import { finishSurfaces } from './graphics/Surfaces'
import { Locomotion } from './firstPerson/Locomotion'
import { ShoulderCamera } from './thirdPerson/ShoulderCamera'
import { Actor } from './actors'
import { hud, install, interpolated, localPlayer } from './controller'
import { audioFrame, rainPhase, pauseScene } from './audio'
import { skyLight, moonbeams, roomDust, windowRain } from './graphics/Weather'
import { brokenGlass } from './graphics/Glass'
import { contactHeight } from './graphics/Contact'

const up = new T.Vector3(0, 1, 0)
class Beam {
  light: T.SpotLight
  halo?: ReturnType<typeof glare>
  volume = new T.Mesh(
    new T.ConeGeometry(1, 1, 28, 1, true).translate(0, -0.5, 0),
    new T.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: T.BackSide,
      blending: T.AdditiveBlending,
      vertexShader:
        'varying float z;varying vec3 n,v;void main(){z=-position.y;n=normalMatrix*normal;vec4 mv=modelViewMatrix*vec4(position,1.);v=mv.xyz;gl_Position=projectionMatrix*mv;}',
      fragmentShader:
        'varying float z;varying vec3 n,v;void main(){float edge=abs(dot(normalize(n),normalize(v)));gl_FragColor=vec4(1.,.71,.45,.098*edge*edge*pow(1.-z,2.)*smoothstep(.0,.052,z));}',
    }),
  )
  axis = new T.Vector3()
  private scratch = new T.Vector3()
  private lens = new T.Vector3()
  private shadowPosition = new T.Vector3()
  private shadowAxis = new T.Vector3()
  constructor(
    public p: Player,
    group: T.Group,
    shadow: number,
    local: boolean,
  ) {
    this.light = new T.SpotLight(
      p.warden ? 0xffc383 : 0xdceeff,
      0,
      p.warden ? 11 : 7,
      p.warden ? 0.35 : 0.436,
      0.63,
      1.68,
    )
    this.light.castShadow = false
    if (p.warden && !local) {
      this.halo = glare(0.39, 0.6)
      group.add(this.halo)
    }
    if (p.warden) this.light.map = reflector(false)
    this.light.shadow.autoUpdate = false
    this.light.shadow.needsUpdate = true
    if (!local && !p.warden) shadow = Math.min(384, shadow)

    this.light.shadow.mapSize.setScalar(shadow || 256)
    this.light.shadow.camera.near = 0.024
    this.light.shadow.bias = -0.00026
    this.light.shadow.normalBias = 0.012
    group.add(this.light, this.light.target, this.volume)
  }
  hide() {
    this.light.intensity = 0
    this.light.castShadow = false
    this.volume.visible = false
    if (this.halo) this.halo.visible = false
  }
  frame(
    p: Player,
    dt: number,
    boxes: Box[],
    vol: boolean,
    source: T.Object3D,
    viewer: T.Vector3,
    selected: boolean,
    changed: boolean,
  ) {
    const wasLit = this.light.intensity > 0
    const acquired = selected && (!this.light.castShadow || !wasLit)
    this.light.castShadow = selected
    this.light.intensity = p.flash && !p.escaped && !p.caught && p.online ? (p.warden ? 51 : 13) : 0
    this.volume.visible = vol && !!this.light.intensity
    if (this.halo) this.halo.visible = this.volume.visible
    if (!this.light.intensity) return
    const e = eye(p),
      d = look(p)
    // Aim from the lamp lens towards the view ray. Reset stale direction
    // after toggling the light instead of sweeping across the room.
    if (!wasLit || acquired || this.axis.dot(d) < -0.85) this.axis.copy(d)
    const v = this.axis
    const o = this.light.position
    const lens = this.lens
      .set(p.warden ? 0 : -0.023, p.warden ? 0 : 0.062, p.warden ? 0.142 : 0.015)
      .applyQuaternion(source.quaternion)
      .add(source.position)
    if (this.halo?.visible) {
      const facing = this.scratch.copy(viewer).sub(lens).normalize().dot(v)
      this.halo.position.copy(lens).addScaledVector(v, 0.008)
      const clearance = T.MathUtils.smoothstep(viewer.distanceTo(lens), 0.15, 1.65)
      this.halo.scale.setScalar(0.33 + 0.67 * clearance)
      this.halo.material.uniforms.strength.value =
        (0.19 + 0.64 * clearance) * T.MathUtils.smoothstep(facing, 0.55, 0.99)
    }
    if (visible(e, lens, boxes, 0.001)) o.copy(lens)
    else o.copy(e)
    let focus = 2.6
    for (const b of boxes) focus = Math.min(focus, ray(e, d, b))
    const aim = this.scratch.copy(d).multiplyScalar(Math.max(0.82, focus)).add(e).sub(o).normalize()
    v.lerp(aim, 1 - Math.exp(-dt * 27)).normalize()
    // Auto-dim the hotspot at arm's length without losing the broad spill.
    const near = T.MathUtils.smoothstep(focus, 0.25, 1.72)
    this.light.intensity *= 0.32 + 0.68 * near
    let offset = 0.018
    for (const b of boxes) offset = Math.min(offset, Math.max(0, ray(o, v, b) - 0.032))
    o.addScaledVector(v, offset)
    if (
      selected &&
      (acquired ||
        changed ||
        o.distanceToSquared(this.shadowPosition) > 0.000225 ||
        v.distanceToSquared(this.shadowAxis) > 0.000064)
    ) {
      this.light.shadow.needsUpdate = true
      this.shadowPosition.copy(o)
      this.shadowAxis.copy(v)
    }
    this.light.target.position.copy(o).addScaledVector(v, 4)
    if (this.volume.visible) {
      let length = 6
      for (const b of boxes) length = Math.min(length, ray(o, v, b))
      this.volume.scale.set(length * 0.26, length, length * 0.26)
      this.volume.position.copy(o)
      this.volume.quaternion.setFromUnitVectors(up, this.scratch.copy(v).negate())
    }
  }
  dispose() {
    this.volume.geometry.dispose()
    this.volume.material.dispose()
    if (this.p.warden) this.light.map?.dispose()
    this.light.dispose()
    this.halo?.geometry.dispose()
    this.halo?.material.dispose()
  }
}
function makeWorld(scene: T.Scene, camera: T.PerspectiveCamera, id: string, shadows: number) {
  const g = new T.Group(),
    env = models.complete_hostel.scene.clone()
  g.add(env, camera)
  const tubes = new Set<T.MeshStandardMaterial>()
  env.traverse((o) => {
    if (!(o instanceof T.Mesh)) return
    o.castShadow = o.receiveShadow = true
    const m = o.material as T.MeshStandardMaterial
    if (m.name === 'tube') tubes.add(m)
    if (m.name === 'alarm') {
      m.emissive.setHex(0xff2110)
      m.emissiveIntensity = 2.9
    }
    if (m.name === 'glow') m.emissiveIntensity = 3
    if (m.name === 'distant') {
      m.color.setHex(0x485567)
      m.emissive.setHex(0xffcd88)
      m.emissiveIntensity = 0.24
    }
    if (m.name === 'glass') m.depthWrite = false
  })
  const windowLight = { value: 1 }
  const clearSurfaces = finishSurfaces(env, windowLight)
  const wing = buildWing(env, g)
  const interior = env
    .getObjectByName('World')!
    .children.filter((o) =>
      /^(Almirah_|Chair_|Cot_|Study_table|Waste_bin|Courtyard_grille|Opposite_hostel|Crompton_fan|Notices|Bed socket|Desk socket|Strip_)/.test(
        o.name,
      ),
    )
  // Static lamps share GPU light slots. Three otherwise evaluates every lamp
  // in every room for every material, even behind closed doors.
  const sources: T.PointLight[] = []
  for (const light of [...g.children]) {
    if (light instanceof T.PointLight) {
      sources.push(light)
      g.remove(light)
    }
  }
  const lamps = Array.from(
    { length: shadows >= 2048 ? 10 : shadows ? 8 : 6 },
    () => new T.PointLight(0xffffff, 0),
  )
  g.add(...lamps)
  const props = items.map((m) => {
    const o = env.getObjectByName(m.node)!
    const obj = new T.Group()
    o.traverse((child) => {
      if (child instanceof T.Mesh && child.material instanceof T.MeshStandardMaterial) {
        child.material = child.material.clone()
        if (child.material.name === 'steel') {
          child.material.envMapIntensity = 2.45
          child.material.normalScale.setScalar(0.27)
          child.material.metalness = 1
          child.material.roughness = 0.69
          child.material.color.multiplyScalar(1.28)
        }
        if (m.node === 'amber_bottle' && child.material.name === 'amber') {
          child.material.roughness = 0.24
          child.material.metalness = 0.06
          child.material.color.multiply(new T.Color(1, 0.76, 0.54))
        }
        if (m.node === 'charging_wires' && child.material.name === 'carbon') {
          child.material.roughness = 0.62
          child.material.metalness = 0.02
        }
        if (m.node === 'tablet_pouch' && child.material.name === 'glass') {
          child.material.roughness = 0.37
          child.material.opacity = 0.68
          child.material.transparent = true
        }
        child.material.emissive.setHex(0xffd3a4)
        child.material.emissiveIntensity = 0.009
      }
    })
    obj.add(o)
    o.position.set(0, -m.h / 2, 0)
    o.rotation.set(-Math.PI / 2, 0, 0)
    g.add(obj)
    return obj
  })
  const animations = new T.AnimationMixer(env)
  const curtain = models.complete_hostel.animations.find((a) => a.name === 'Breeze')
  if (curtain) animations.clipAction(curtain).play()
  const fan = env.getObjectByName('Fan_rotor')!,
    rocker = env.getObjectByName('Rocker')!
  const leaves = hingeNames.map((n) => env.getObjectByName(n)!)
  const handles = ['Lever_207_-1', 'Lever_207_1'].map((n) => env.getObjectByName(n)!)
  const actors = new Map<string, Actor>(),
    beams = new Map<string, Beam>()
  for (const p of latest()!.players) {
    const actor = new Actor(p, p.id === id || shadows >= 1024)
    actors.set(p.id, actor)
    g.add(actor.root)
    beams.set(p.id, new Beam(p, g, shadows, p.id === id))
  }
  // Lend the phone projection to the nearest student light. Keep the count
  // of projected shadow maps constant even when another player takes over.
  const phoneMap = reflector(true)
  const phoneHolder = [...beams.values()].find((b) => !b.p.warden)
  const shoulder = new ShoulderCamera()
  const locomotion = new Locomotion()
  const storm = rain(shadows >= 1024 ? 1650 : 480)
  g.add(storm.mesh)
  const fill = new T.PointLight(0xd8e9ef, 0.069, 0.96)
  fill.position.set(-0.03, 0.12, -0.21)
  camera.add(fill)
  const hemi = new T.HemisphereLight(0xa5bfcf, 0x645549, 0.58)
  g.add(hemi)
  function lamp(x: number, y: number, z: number, c: number, p: number, r: number) {
    const light = new T.PointLight(c, p, r)
    light.position.set(x, y, z)
    sources.push(light)
    return light
  }
  // The metal shade directs the desk light onto the table and floor.
  const desk = new T.SpotLight(0xffbb78, 4, 5.9, 1.32, 0.63, 1.72)
  desk.position.set(-0.65, 1.215, -6.416)
  desk.target.position.set(-0.4, 0.3, -5.8)
  // A second cached map grounds the books, props and hands in the small pool
  // of warm light. Restrict its frustum and updates to the desk end of 207.
  desk.castShadow = shadows >= 1024
  desk.shadow.autoUpdate = false
  desk.shadow.needsUpdate = true
  desk.shadow.mapSize.setScalar(shadows >= 2048 ? 1024 : 512)
  desk.shadow.camera.near = 0.085
  desk.shadow.normalBias = 0.005
  desk.shadow.bias = -0.00038
  const bulb = glare(0.49, 0.61)
  bulb.position.set(-0.678, 1.279, -6.392)
  g.add(desk, desk.target, bulb)
  const bounce = lamp(0, 0, 0, 0xffcc97, 0, 2.55)
  const night = lamp(0.54, 2.35, -6.94, 0x89c6e6, 5, 6)
  // Warm diffuse return from the wood under the desk shade.
  const deskReturn = lamp(-0.48, 1.05, -5.89, 0xffad6e, 0.64, 2.55)
  const bleed = lamp(0.16, 0.16, -0.03, 0xff2212, 0.76, 2.9)
  const red = lamp(-1.26, 2.54, 0.52, 0xff321f, 9, 3.36)
  lamp(1.69, 2.56, 0.51, 0xffbd87, 2.22, 3.82)
  lamp(-5, 2.45, 1.56, 0xff4328, 2.45, 2.66)
  const exitRim = lamp(5, 2.45, 1.56, 0xff391e, 3.65, 3.16)
  for (const x of [-5.1, 2.02]) lamp(x, 3.04, 1.49, 0x93c7c3, 5.9, 5.65)
  lamp(-2.12, 2.18, -9.2, 0x627cc1, 9, 10)
  const strips = [-3.8, 3.8].map((x) => lamp(x, 2.68, -3.7, 0xbbdbff, 0, 10))
  const ranked = sources.map((source) => ({
    source,
    room: source.position.z > 4 ? wingIndex(source.position.x) : -1,
    priority: 0,
  }))
  function placeLights(viewer: T.Vector3, doors: number[]) {
    for (const entry of ranked) {
      const l = entry.source
      const range = l.position.distanceTo(viewer)
      const outside =
        entry.room >= 0 &&
        Math.abs(doors[5 + entry.room]) <= 0.001 &&
        (viewer.z < 2.85 || wingIndex(viewer.x) !== entry.room)
      const doorway =
        entry.room >= 0 && !(viewer.z > 2.85 && wingIndex(viewer.x) === entry.room)
          ? T.MathUtils.smoothstep(Math.abs(doors[5 + entry.room]), 0, 0.25)
          : 1
      const weight = outside
        ? 0
        : doorway * (1 - T.MathUtils.smoothstep(range, l.distance + 1, l.distance + 5))
      entry.priority = (weight * l.intensity) / (1 + range * range)
    }
    ranked.sort((a, b) => b.priority - a.priority)
    for (let i = 0; i < lamps.length; i++) {
      const { source, priority } = ranked[i]
      // Fade each lamp to zero as it crosses the last available slot.
      // Swapping two similar priorities must not pop a wall from red to blue.
      const cutoff = ranked[lamps.length]?.priority ?? 0
      const slot = lamps[i]
      slot.position.copy(source.position)
      slot.distance = source.distance
      slot.color.copy(source.color)
      slot.intensity =
        source.intensity * T.MathUtils.smoothstep(priority, cutoff, cutoff + Math.max(0.026, cutoff * 0.32))
    }
  }
  const key = new T.SpotLight(0xa5bfd3, 14, 11, 1.29, 0.87, 1.8)
  key.position.set(1.32, 3.21, -5.51)
  key.target.position.set(-0.27, 0, -2.15)
  key.castShadow = !!shadows
  key.shadow.autoUpdate = false
  key.shadow.needsUpdate = true
  key.shadow.mapSize.setScalar(shadows || 512)
  key.shadow.bias = -0.00018
  key.shadow.normalBias = 0.012
  g.add(key, key.target)
  const glass = windowRain()
  const rays = moonbeams(shadows ? 12 : 5)
  const dust = roomDust(shadows ? 1900 : 470)
  g.add(glass.pane, dust.mesh, rays.mesh)
  // Soft contact under the cots and furniture, independent of the shadow preset.
  const blob = document.createElement('canvas')
  blob.width = blob.height = 128
  const ctx = blob.getContext('2d')!,
    grad = ctx.createRadialGradient(64, 64, 2, 64, 64, 64)
  grad.addColorStop(0, '#000b')
  grad.addColorStop(0.61, '#0007')
  grad.addColorStop(1, '#0000')
  ctx.fillStyle = grad
  ctx.fillRect(0, 0, 128, 128)
  const tex = new T.CanvasTexture(blob),
    shadowGeo = new T.PlaneGeometry(1, 1),
    shadowMat = new T.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false })
  const contacts: T.Mesh[] = []
  function shadow(x: number, y: number, z: number, w: number, d: number) {
    const m = new T.Mesh(shadowGeo, shadowMat)
    m.position.set(x, y, z)
    m.rotation.x = -Math.PI / 2
    m.scale.set(w, d, 1)
    contacts.push(m)
    return m
  }
  for (const x of [-1, 1]) {
    shadow(3.4 * x, 0.004, -2.8, 1.46, 2.81)
    shadow(3.14 * x, 0.004, -6.57, 2.34, 1.91)
    shadow(0.54 * x, 0.004, -5.72, 1.42, 1.77)
  }
  rooms.forEach((room, i) => wing.interiors[i].push(shadow(room.bed, 0.004, 5.85, 1.46, 2.81)))
  // Penumbra widens with the distance of the occluder above the floor.
  const penumbra = new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    vertexShader: `varying vec2 patchUV;
      void main(){patchUV=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader: `varying vec2 patchUV;
      void main(){
        float s=patchUV.y;
        float d=length(vec2((patchUV.x-.5)/(.12+.39*s),max(.0,.17-s)*5.8));
        float edge=1.-smoothstep(.36-.25*s,1.,d);
        float fade=(1.-smoothstep(.48,1.,s))*smoothstep(0.,.16,s);
        gl_FragColor=vec4(.001,.002,.004,edge*fade*(.61-.35*s));
      }`,
  })
  const feet = new Map(
    Array.from(actors.keys(), (id) => [
      id,
      [
        shadow(0, 0.005, 0, 0.35, 0.53),
        shadow(0, 0.005, 0, 0.35, 0.53),
        shadow(0, 0.003, 0, 1.09, 0.86),
        new T.Mesh(shadowGeo, penumbra),
      ],
    ]),
  )
  for (const patches of feet.values()) g.add(patches[3])
  const shade = items.map((m) => shadow(0, 0, 0, m.w * 1.9, m.d * 2.1))
  // One transparent draw for the contact spots. Their object transforms stay
  // local so the wing, props and shoes can update independently.
  const contactBatch = new T.InstancedMesh(shadowGeo, shadowMat, contacts.length)
  contactBatch.instanceMatrix.setUsage(T.DynamicDrawUsage)
  contactBatch.frustumCulled = false
  g.add(contactBatch)
  const propMaterials = props.map((prop) => {
    const surfaces: T.MeshStandardMaterial[] = []
    prop.traverse((o) => {
      if (o instanceof T.Mesh && o.material instanceof T.MeshStandardMaterial) surfaces.push(o.material)
    })
    return surfaces
  })
  let currentLight = false,
    switched = 0,
    adapted = 0
  const foot = new T.Vector3(),
    attention = new T.Vector3()
  const placing = new Map<number, string>()
  const reflections = new Map<T.MeshStandardMaterial, number>()
  const previousDoors: number[] = []
  const cachedDoors: number[] = Array(hingeNames.length).fill(NaN)
  const boxes: Box[] = [...fixed, ...hingeNames.map((_, j) => hinge(j, 0))]
  const hingeStart = fixed.length
  const shadowStart = { x: 0, y: 0, z: 0 }
  const shadowDir = { x: 0, y: 0, z: 0 }
  let lastEnv = -1
  const itemContacts = props.map(() => ({ height: 0.004, weight: 0, dirty: true }))
  const previousPoses = new Map<string, Player>()
  const previousItems = props.map(() => ({
    position: new T.Vector3(),
    rotation: new T.Quaternion(),
    state: '',
  }))
  const shards = brokenGlass()
  g.add(shards.group)
  lightMaterials(g)
  const itemRotation = new T.Quaternion()
  let nextKey = 0,
    nextDesk = 0,
    deskDirty = false,
    keyDirty = false,
    settling = 0,
    deskSettling = 0
  let lastThird = false,
    t = 0
  function frame(dt: number) {
    const s = latest()
    if (!s) return
    if (s.paused) {
      pauseScene(true)
      return
    }
    pauseScene(false)
    t += dt
    const controls = useSettings.getState()
    const me = locomotion.update(localPlayer(s, dt), dt, t, controls.motion),
      smooth = interpolated(s, me)
    let doorsMoved = false
    for (let j = 0; j < smooth.doors.length; j++) {
      const angle = smooth.doors[j]
      if (angle !== cachedDoors[j]) {
        cachedDoors[j] = angle
        boxes[hingeStart + j] = hinge(j, angle)
        doorsMoved = true
      }
    }
    const player = smooth.players.find((p) => p.warden && p.online)
    const urgency = s.phase === 'playing' ? 1 - T.MathUtils.smoothstep(s.ends - s.time, 0, 20000) : 0
    audioFrame(me, player, s.doors, Math.max(urgency, s.entry ? 0.52 : 0))
    const sky = controls.motion ? skyLight(rainPhase()) : 0
    storm.time.value = t
    const inside = me.z < 0.17,
      connected = Math.abs(smooth.doors[0]) > 0.001
    const roomVisible = inside || connected
    for (const node of interior) node.visible = roomVisible
    storm.mesh.visible = roomVisible
    bulb.visible = roomVisible
    glass.pane.visible = roomVisible && controls.textures < 2
    const canSeeZone = (x: number, z: number) => wing.visible(x, z) && (connected || z < 0.17 === inside)
    glass.uniforms.time.value = t
    glass.uniforms.sky.value = sky
    dust.uniforms.time.value = t
    dust.uniforms.lengthM.value = 0
    const glow = s.unlocked ? T.MathUtils.smoothstep(s.time - (s.openedAt ?? 0), 0, RULES.gateTime) : 0
    wing.frame(t, !!s.keyOwner, s.unlocked, smooth.doors, me.x, me.z, glow)
    animations.update(dt)
    fan.rotation.z = t * 2.05
    fan.rotation.x = 0.011 * Math.sin(t * 2.05)
    leaves.forEach((o, i) => {
      o.rotation.z = hinge(i, smooth.doors[i]).a
    })
    handles.forEach((o) => {
      o.rotation.y = -0.51 * Math.sin(Math.PI * Math.abs(smooth.doors[0]))
    })
    rocker.rotation.x = T.MathUtils.damp(rocker.rotation.x, s.light ? 0.4 : 0, 20, dt)
    if (s.light !== currentLight) {
      switched = t
      currentLight = s.light
    }
    const elapsed = t - switched,
      lit = s.light ? (elapsed < 0.38 && Math.sin(elapsed * 45) < 0 ? 0.09 : 1) : 0
    adapted = T.MathUtils.damp(adapted, lit, lit ? 3.2 : 1.45, dt)
    for (const m of tubes) m.emissive.setHex(lit > 0.5 ? 0xcce2ff : 0x0)
    for (const l of strips) l.intensity = lit * (24 - 7 * adapted)
    key.intensity = 6.4 + lit * 21
    rays.mesh.visible = roomVisible && (controls.beams || sky > 0.05)
    rays.update(sky, adapted)
    windowLight.value = (1.28 + sky * 2.55) * (1 - 0.35 * adapted)
    deskReturn.intensity = 0.62 - 0.24 * adapted
    hemi.intensity = 0.42 + adapted * 0.26
    night.intensity = 8.5 + Math.sin(t * 0.63) * 0.27 + sky * 17
    night.color.setRGB(0.25 + 0.27 * sky, 0.56 + 0.21 * sky, 1)
    key.intensity += sky * 5
    hemi.intensity += sky * 0.095
    desk.color.setRGB(1, 0.48 + 0.024 * Math.sin(t * 2.7), 0.205)
    desk.intensity = 3.42 + 0.065 * Math.sin(t * 12)
    if (!roomVisible) key.intensity = desk.intensity = night.intensity = deskReturn.intensity = 0
    red.intensity = 5.2 + Math.sin(t * 8) * 0.33 + (Math.sin(t * 3.37) > 0.987 ? -4.8 : 0)
    const opening = T.MathUtils.smoothstep(Math.abs(smooth.doors[0]), 0, 0.82)
    exitRim.color.setRGB(1 - 0.76 * glow, 0.045 + 0.57 * glow, 0.013 + 0.92 * glow)
    exitRim.intensity = 3.65 + (s.keyOwner ? 1.05 : 0) + 2.6 * glow
    bleed.intensity = 0.16 + opening * 1.02
    // Keep the hall's red fixture on its own side of the closed door.
    if (inside) red.intensity *= 0.08 + 0.92 * opening
    camera.position.set(me.x, locomotion.height, me.z)
    camera.rotation.set(me.pitch, me.yaw, locomotion.roll, 'YXZ')
    camera.fov = T.MathUtils.radToDeg(
      2 *
        Math.atan(
          Math.tan(T.MathUtils.degToRad(controls.fov + locomotion.fovKick) / 2) /
            Math.max(camera.aspect, 0.98),
        ),
    )
    if (controls.motion && (me.action === 'Push' || me.action === 'Stagger')) {
      const life = T.MathUtils.clamp((s.time - me.actionAt) / 470, 0, 1)
      const shock = Math.sin(Math.PI * Math.sqrt(life)) * (me.action === 'Push' ? 1 : -1.6)
      camera.fov += 3.8 * shock
      camera.rotation.z += 0.024 * shock
    }
    camera.updateProjectionMatrix()
    camera.updateMatrixWorld()
    const view = hud.getState()
    const third = shoulder.update(camera, boxes, view.third, view.side, dt, smooth.players, me)
    const ambient = me.z < 0.16 ? 0.14 + 0.32 * adapted : me.z > 3 ? 0.21 : 0.16
    const nextEnv = T.MathUtils.damp(scene.environmentIntensity, ambient, 5, dt)
    if (Math.abs(nextEnv - lastEnv) > 1e-4) {
      scene.environmentIntensity = nextEnv
      lastEnv = nextEnv
      const envScale = nextEnv / 0.46
      for (const [m, intensity] of reflections) m.envMapIntensity = intensity * envScale
    }
    fill.intensity = T.MathUtils.damp(fill.intensity, third ? 0.76 : 0.097, 14, dt)
    fill.distance = T.MathUtils.damp(fill.distance, third ? 1.54 : 1.33, 14, dt)
    fill.position.x = T.MathUtils.damp(fill.position.x, third ? -0.19 : -0.22, 14, dt)
    fill.position.y = T.MathUtils.damp(fill.position.y, third ? 0.32 : 0.3, 14, dt)
    fill.position.z = T.MathUtils.damp(fill.position.z, third ? -0.32 : -0.04, 14, dt)
    // Keep a clear line of sight at arm's length. Ignore people behind us
    // and on the other side of a door, even when they are very close.
    let tuck = 0
    if (!third && !me.warden) {
      const forward = look(me)
      for (const p of smooth.players) {
        if (p.id === id || !p.online || p.escaped) continue
        const x = p.x - me.x,
          z = p.z - me.z
        const range = Math.hypot(x, z)
        if (range >= 0.96) continue
        const facing = (forward.x * x + forward.z * z) / Math.max(0.01, range)
        if (facing < 0.28 || !visible(eye(me), eye(p), boxes)) continue
        tuck = Math.max(
          tuck,
          T.MathUtils.smoothstep(facing, 0.28, 0.75) * (1 - T.MathUtils.smoothstep(range, 0.5, 0.96)),
        )
      }
    }
    const localHands = actors.get(id)!.holding
    // Keep the phone and carried objects within a narrow portrait frustum.
    localHands.gripWidth = third ? 1 : T.MathUtils.clamp(camera.aspect * 1.41, 0.52, 1)
    localHands.tuck = T.MathUtils.damp(localHands.tuck, tuck, 13, dt)
    placing.clear()
    let changed = smooth.doors.some((v, j) => v !== previousDoors[j])
    if (changed) for (let j = 0; j < smooth.doors.length; j++) previousDoors[j] = smooth.doors[j]
    let selected = '',
      nearest = Infinity
    for (const remote of smooth.players) {
      const p = remote.id === id ? me : remote
      const prev = previousPoses.get(p.id)
      if (
        !prev ||
        Math.hypot(p.x - prev.x, p.z - prev.z) > 0.028 ||
        Math.abs(p.yaw - prev.yaw) > 0.04 ||
        Math.abs(p.pitch - prev.pitch) > 0.05 ||
        prev.flash !== p.flash ||
        prev.crouch !== p.crouch ||
        prev.actionAt !== p.actionAt ||
        prev.online !== p.online ||
        prev.escaped !== p.escaped
      ) {
        if (p.z < -3.35 || (prev && prev.z < -3.35)) deskSettling = t + 0.3
        if (prev) Object.assign(prev, p)
        else previousPoses.set(p.id, { ...p })
        changed = true
      }
      if (p.online && !p.escaped && p.action && s.time - p.actionAt < 800) {
        changed = true
        if (p.z < -3.35) deskSettling = t + 0.22
      }
      if (!p.flash || !p.online || p.escaped || p.caught || !canSeeZone(p.x, p.z)) continue
      const distance = p.id === id ? -1 : Math.hypot(p.x - me.x, p.z - me.z)
      if (distance < nearest) {
        nearest = distance
        selected = p.id
      }
    }
    const chosen = beams.get(selected || id)
    const phone = chosen && !chosen.p.warden ? chosen : phoneHolder
    for (const beam of beams.values())
      if (!beam.p.warden) {
        const nextMap = beam === phone ? phoneMap : null
        if (beam.light.map !== nextMap) beam.light.map = nextMap
      }
    for (const item of smooth.items) {
      const prev = previousItems[item.id]
      if (
        prev.state !== item.state ||
        prev.position.distanceToSquared(item) > 0.0004 ||
        prev.rotation.angleTo(itemRotation.fromArray(item.rot)) > 0.06
      ) {
        if (prev.position.z < -3.35 || item.z < -3.35) deskSettling = t + 0.38
        prev.position.copy(item)
        prev.rotation.fromArray(item.rot)
        prev.state = item.state
        itemContacts[item.id].dirty = true
        changed = true
      }
    }
    changed ||= third !== lastThird
    if (changed) settling = t + 0.22
    keyDirty ||= changed || t < settling
    deskDirty ||= desk.castShadow && t < deskSettling
    if (roomVisible && key.castShadow && keyDirty && t >= nextKey) {
      key.shadow.needsUpdate = true
      nextKey = t + 1 / 36
      keyDirty = false
    }
    if (roomVisible && deskDirty && t >= nextDesk) {
      desk.shadow.needsUpdate = true
      nextDesk = t + 1 / 24
      deskDirty = false
    }
    lastThird = third
    for (const remote of smooth.players) {
      const local = remote.id === id,
        p = local ? me : remote
      const actor = actors.get(p.id)!
      if (!local && !canSeeZone(p.x, p.z)) {
        actor.root.visible = false
        for (const patch of feet.get(p.id)!) patch.visible = false
        beams.get(p.id)!.hide()
        continue
      }
      const held = s.items.find((i) => i.owner === p.id)
      const putting =
        p.action === 'Hide_object' && s.time - p.actionAt < 385 && p.targetId !== undefined
          ? s.items[p.targetId]
          : undefined
      if (putting && putting.state === 'HIDDEN' && !held) placing.set(putting.id, p.id)
      const carried = held ?? putting
      const cleaning =
        p.action === 'Pick_up' && p.targetId !== undefined && s.items[p.targetId]?.brokenAt !== undefined
      const stress = player ? Math.max(0, 1 - Math.hypot(p.x - player.x, p.z - player.z) / 5) : 0
      // Keep the gaze target at the player's eyes across both camera modes.
      const nearby = !local && !p.caught && Math.hypot(me.x - p.x, me.z - p.z) < 3.5
      const viewer =
        nearby && visible(eye(p), eye(me), boxes) ? attention.set(me.x, locomotion.height, me.z) : undefined
      if (!local) {
        const metres = Math.hypot(camera.position.x - p.x, camera.position.z - p.z)
        actor.portrait.setDistance(metres)
        actor.setGearDistance(metres)
      }
      actor.frame(
        p,
        s.time,
        dt,
        carried?.id ?? -1,
        boxes,
        smooth.doors,
        local && !third,
        local && view.inspect,
        p.warden ? Number(s.entry) : stress,
        controls.motion,
        undefined,
        cleaning ? s.items[p.targetId!] : carried,
        locomotion.height,
        viewer,
      )
      if (third && !local && ![eye(p), { ...p, y: p.y + 0.77 }].some((pt) => visible(eye(me), pt, boxes))) {
        actor.root.visible = false
      }
      feet.get(p.id)!.forEach((patch, i) => {
        patch.visible = actor.root.visible
        if (!patch.visible) return
        if (i === 3) {
          // Use the dominant practical light in each room. Clip the long axis
          // against solid geometry so shadows stop at closed doors and walls.
          const hall = p.z >= 0 && p.z < 3
          const x = p.x - (hall ? -1.26 : p.z > 0 ? rooms[wingIndex(p.x)].x : 0.54)
          const z = p.z - (hall ? 0.52 : p.z > 0 ? 8.75 : -6.94)
          const d = Math.hypot(x, z) || 0.001
          shadowDir.x = x / d
          shadowDir.y = 0
          shadowDir.z = z / d
          let length = Math.min(2.45, 0.72 + d * 0.38) * (p.crouch ? 0.62 : 1) * (1 - 0.26 * adapted)
          shadowStart.x = p.x
          shadowStart.y = p.y + 0.04
          shadowStart.z = p.z
          for (const b of boxes) length = Math.min(length, ray(shadowStart, shadowDir, b))
          patch.position.set(
            p.x + shadowDir.x * length * 0.38,
            p.y + 0.0035,
            p.z + shadowDir.z * length * 0.38,
          )
          patch.scale.set(1.04 + length * 0.19, length * 1.24, 1)
          patch.rotation.set(-Math.PI / 2, Math.atan2(-shadowDir.x, -shadowDir.z), 0, 'YXZ')
          return
        }
        const at =
          i === 2 ? actor.body.position : actor.bones.get(i ? 'FootR' : 'FootL')!.getWorldPosition(foot)
        const f = i === 2 ? 0 : 0.071
        patch.position.set(at.x - Math.sin(p.yaw) * f, p.y + 0.005, at.z - Math.cos(p.yaw) * f)
        patch.rotation.set(-Math.PI / 2, p.yaw, 0, 'YXZ')
        if (i !== 2) {
          const lift = T.MathUtils.smoothstep(at.y - p.y, 0.11, 0.29)
          patch.scale.set(0.35 * (1 - lift), 0.53 * (1 - lift), 1)
        }
      })
      const gear = actor.holding
      beams.get(p.id)?.frame(
        p,
        dt,
        boxes,
        controls.beams,
        p.warden ? gear.torch : gear.phone,
        camera.position,
        // Keep a shadow slot reserved when every torch is off. Switching
        // the local torch can then reuse the already compiled PBR shaders.
        selected ? selected === p.id : local,
        changed,
      )
    }
    const primary = beams.get(selected)
    let reflected = 0
    if (primary?.light.intensity) {
      const { light, axis } = primary
      let hit = 5
      for (const box of boxes) hit = Math.min(hit, ray(light.position, axis, box))
      if (hit < 5) {
        bounce.position.copy(light.position).addScaledVector(axis, Math.max(0, hit - 0.34))
        // Wood returns warm light. Damp plaster is cooler and less saturated.
        const at = bounce.position
        const wood = at.z < -0.2 && (at.z < -5.6 || (Math.abs(at.x) < 0.98 && at.z > -0.68))
        bounce.color.copy(light.color)
        if (wood) {
          bounce.color.g *= 0.74
          bounce.color.b *= 0.54
        } else {
          bounce.color.r *= 0.78
          bounce.color.g *= 0.94
        }
        reflected = Math.min(0.89, light.intensity * 0.039) * (1 - T.MathUtils.smoothstep(hit, 0.52, 5))
      }
    }
    bounce.intensity = T.MathUtils.damp(bounce.intensity, reflected, 26, dt)
    placeLights(camera.position, smooth.doors)
    if (primary?.volume.visible) {
      dust.uniforms.source.value.copy(primary.light.position)
      dust.uniforms.axis.value.copy(primary.axis)
      dust.uniforms.lengthM.value = primary.volume.scale.y
      dust.uniforms.tint.value.copy(primary.light.color)
    }
    shards.group.visible = false
    for (const i of smooth.items) {
      const m = props[i.id]
      if (i.brokenAt !== undefined) {
        m.visible = shade[i.id].visible = false
        if (i.state === 'EXPOSED' && canSeeZone(i.x, i.z))
          shards.update(i, (serverTime() - i.brokenAt) / 1000, boxes)
        continue
      }
      const spec = items[i.id]
      const owner = i.owner || placing.get(i.id)
      m.visible = !!owner || (i.state !== 'HIDDEN' && canSeeZone(i.x, i.z))
      const glint =
        i.state === 'EXPOSED'
          ? 0.008 + 0.027 * Math.pow(Math.max(0, Math.sin(t * 1.87 + i.id * 1.74)), 20)
          : 0.004
      for (const material of propMaterials[i.id]) material.emissiveIntensity = glint
      const sh = shade[i.id]
      sh.visible = m.visible && i.state === 'EXPOSED'
      if (!m.visible) continue
      if (owner) {
        const actor = actors.get(owner)
        m.visible = !!actor?.root.visible
        if (actor) {
          m.position.copy(actor.holding.grip.position)
          m.quaternion.copy(actor.holding.grip.quaternion)
        }
      } else {
        m.position.set(i.x, i.y, i.z)
        m.quaternion.set(...i.rot)
        if (sh.visible) {
          const cached = itemContacts[i.id]
          if (cached.dirty || doorsMoved) {
            const contact = contactHeight(i, m.quaternion, spec, boxes)
            cached.height = contact.height
            cached.weight = contact.weight
            cached.dirty = false
          }
          sh.position.set(i.x, cached.height, i.z)
          sh.visible = cached.weight > 0.01
          sh.scale.set(spec.w * 1.9 * cached.weight, spec.d * 2.1 * cached.weight, 1)
          sh.rotation.z = m.rotation.y
        }
      }
    }
    contactBatch.count = 0
    for (const patch of contacts) {
      if (!patch.visible) continue
      patch.updateMatrix()
      contactBatch.setMatrixAt(contactBatch.count++, patch.matrix)
    }
    contactBatch.instanceMatrix.needsUpdate = true
  }
  return {
    group: g,
    reflections,
    frame,
    dispose() {
      for (const a of actors.values()) a.dispose()
      for (const m of props)
        m.traverse((o) => {
          if (o instanceof T.Mesh) o.material.dispose()
        })
      for (const b of beams.values()) b.dispose()
      phoneMap.dispose()
      for (const lamp of [...sources, ...lamps]) lamp.dispose()
      wing.dispose()
      clearSurfaces()
      bulb.geometry.dispose()
      bulb.material.dispose()
      storm.dispose()
      animations.stopAllAction()
      animations.uncacheRoot(env)
      key.dispose()
      desk.dispose()
      tex.dispose()
      penumbra.dispose()
      contactBatch.dispose()
      shadowMat.dispose()
      shadowGeo.dispose()
      shards.dispose()
      glass.dispose()
      rays.dispose()
      dust.dispose()
      camera.remove(fill)
      fill.dispose()
      g.remove(camera)
      g.clear()
    },
  }
}
function Scene() {
  const { gl, scene, camera } = useThree(),
    id = useSession((s) => s.id),
    shadows = useSettings((s) => s.shadows)
  const world = useMemo(
    () => makeWorld(scene, camera as T.PerspectiveCamera, id, shadows),
    [scene, camera, id, shadows],
  )
  useEffect(() => install(gl.domElement), [gl])
  useEffect(() => {
    // Capture a static Room 207 probe once per world, before players and live props enter it.
    const pmrem = new T.PMREMGenerator(gl),
      room = new T.Scene()
    const source = models.complete_hostel.scene.clone()
    for (const item of items) source.getObjectByName(item.node)!.visible = false
    const warm = new T.PointLight(0xffac62, 7.2, 6)
    warm.position.set(-0.65, 1.15, -6.39)
    const blue = new T.PointLight(0x93c8f2, 10, 7)
    blue.position.set(0.45, 2.6, -6.65)
    room.add(source, warm, blue, new T.HemisphereLight(0xf1f6ff, 0xb4998d, 1.5))
    const env = pmrem.fromScene(room, 0, 0.08, 24, {
      size: shadows >= 1024 ? 256 : 128,
      position: new T.Vector3(0.18, 1.32, -5.65),
    })
    scene.environment = env.texture
    scene.environmentIntensity = 0.14
    world.group.traverse((o) => {
      if (
        o instanceof T.Mesh &&
        o.material.envMapIntensity !== undefined &&
        o.material.envMapIntensity !== 1
      ) {
        world.reflections.set(o.material, o.material.envMapIntensity)
        o.material.envMap = env.texture
        o.material.needsUpdate = true
      }
    })
    pmrem.dispose()
    room.clear()
    return () => {
      scene.environment = null
      env.dispose()
    }
  }, [gl, scene, world])
  useEffect(() => () => world.dispose(), [world])
  const warmed = useRef<typeof world | null>(null)
  useFrame((_, dt) => {
    world.frame(Math.min(0.065, dt))
    if (scene.environment && warmed.current !== world) {
      // Compile hidden shoulder, torch and glass programs during the role reveal.
      // Match the linear render target used by the post-processing composer.
      warmed.current = world
      const prev = gl.getRenderTarget()
      const target = new T.WebGLRenderTarget(1, 1)
      try {
        gl.setRenderTarget(target)
        gl.compile(scene, camera)
      } finally {
        gl.setRenderTarget(prev)
        target.dispose()
      }
    }
  })
  return <primitive object={world.group} dispose={null} />
}
function NormalBudget({ economy }: { economy: boolean }) {
  const { normalPass, composer } = useContext(EffectComposerContext)
  const configured = useRef(false)
  useFrame(() => {
    if (normalPass && normalPass.enabled !== !economy) normalPass.enabled = !economy
    if (configured.current) return
    // EffectGroup adds a final copy pass. Encode its linear output for the display.
    const last = composer.passes.at(-1)
    if (last instanceof CopyPass && last.fullscreenMaterial instanceof CopyMaterial) {
      const m = last.fullscreenMaterial
      if (!m.defines.COLOR_SPACE_CONVERSION) {
        m.defines.COLOR_SPACE_CONVERSION = '1'
        m.needsUpdate = true
      }
      configured.current = true
    }
  })
  return null
}
function Post({ economy }: { economy: boolean }) {
  const s = useSettings()
  const ao = s.ao
  return (
    <EffectComposer enableNormalPass={ao} multisampling={s.aa && s.preset === 3 ? 2 : 0}>
      <NormalBudget economy={economy} />
      <EffectGroup enabled={!economy}>
        {ao ? (
          <SSAO
            samples={8}
            rings={4}
            radius={0.14}
            intensity={12}
            worldDistanceThreshold={12}
            worldDistanceFalloff={2}
            worldProximityThreshold={0.44}
            worldProximityFalloff={0.12}
            blendFunction={BlendFunction.MULTIPLY}
          />
        ) : (
          <></>
        )}
        {s.bloom ? <Bloom luminanceThreshold={1.04} intensity={0.29} mipmapBlur /> : <></>}
      </EffectGroup>
      <ToneMapping mode={ToneMappingMode.ACES_FILMIC} />
      <HueSaturation saturation={-0.14} />
      {s.aa && s.preset !== 3 ? <FXAA /> : <></>}
      <Vignette offset={0.2} darkness={0.62} />
      {s.grain ? <Noise opacity={0.027} blendFunction={BlendFunction.SOFT_LIGHT} /> : <></>}
    </EffectComposer>
  )
}
function Scale() {
  const [economy, setEconomy] = useState(false)
  const resolution = useSettings((s) => s.resolution)
  const { setDpr, size } = useThree()
  const stats = useRef(new FrameBudget())
  useEffect(() => {
    stats.current = new FrameBudget()
    setEconomy(false)
    setDpr(renderRatio(resolution, 1, size.width, size.height, mobile))
  }, [resolution, size.width, size.height, setDpr])
  useFrame((_, dt) => {
    if (document.hidden || latest()?.paused || latest()?.phase !== 'playing') return
    const budget = stats.current
    if (!budget.update(dt)) return
    setEconomy(budget.economy)
    setDpr(renderRatio(resolution, budget.scale, size.width, size.height, mobile))
  })
  return <Post economy={economy} />
}
export default function World() {
  const s = useSettings()
  return (
    <div className="world absolute inset-0">
      <Canvas
        gl={{ antialias: false, powerPreference: 'high-performance' }}
        shadows={s.shadows ? 'soft' : 'basic'}
        dpr={s.resolution / 100}
        camera={{ near: 0.032, far: 39, fov: 62 }}
      >
        <color attach="background" args={['#090e1c']} />
        <fogExp2 attach="fog" args={['#172629', 0.069]} />
        {new URLSearchParams(location.search).has('profile') && <Profile />}
        <Scale />
        <Scene />
      </Canvas>
    </div>
  )
}

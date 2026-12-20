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
  wing as rooms,
  wingIndex,
  hinge,
  visible,
  hingeNames,
  items,
  ray,
  solids,
  type Box,
} from '../../../shared/scene'
import { look, eye, type Player } from '../../../shared/game'
import { useSettings } from '../stores/settings'
import { latest, useSession } from '../stores/session'
import { models } from './assets'
import { glare, rain, reflector } from './graphics/Atmosphere'
import { finishSurfaces } from './graphics/Surfaces'
import { Locomotion } from './firstPerson/Locomotion'
import { ShoulderCamera } from './thirdPerson/ShoulderCamera'
import { Actor } from './actors'
import { hud, install, interpolated, localPlayer } from './controller'
import { audioFrame } from './audio'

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
    if (local || p.warden) this.light.map = reflector(!p.warden)
    this.light.shadow.autoUpdate = false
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
    const acquired = selected && !this.light.castShadow
    this.light.castShadow = selected
    this.light.intensity = p.flash && !p.escaped && !p.caught && p.online ? (p.warden ? 51 : 13) : 0
    this.volume.visible = vol && !!this.light.intensity
    if (this.halo) this.halo.visible = this.volume.visible
    if (!this.light.intensity) return
    const e = eye(p),
      d = look(p)
    const v = this.axis.lerp(this.scratch.copy(d), 1 - Math.exp(-dt * 24)).normalize()
    const o = this.light.position
    const lens = this.lens
      .set(p.warden ? 0 : -0.023, p.warden ? 0 : 0.062, p.warden ? 0.142 : 0.015)
      .applyQuaternion(source.quaternion)
      .add(source.position)
    if (this.halo?.visible) {
      const facing = this.scratch.copy(viewer).sub(lens).normalize().dot(v)
      this.halo.position.copy(lens).addScaledVector(v, 0.008)
      this.halo.material.uniforms.strength.value = 0.86 * T.MathUtils.smoothstep(facing, 0.55, 0.99)
    }
    if (visible(e, lens, boxes, 0.001)) o.copy(lens)
    else o.copy(e)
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
    this.light.map?.dispose()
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
  const clearSurfaces = finishSurfaces(env)
  const wing = buildWing(env, g)
  // Static lamps share GPU light slots. Three otherwise evaluates every lamp
  // in every room for every material, even behind closed doors.
  const sources: T.PointLight[] = []
  for (const light of [...g.children]) {
    if (light instanceof T.PointLight) {
      sources.push(light)
      g.remove(light)
    }
  }
  const lamps = Array.from({ length: shadows >= 2048 ? 10 : 8 }, () => new T.PointLight(0xffffff, 0))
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
  const bulb = glare(0.49, 0.61)
  bulb.position.set(-0.678, 1.279, -6.392)
  g.add(desk, desk.target, bulb)
  const night = lamp(0.54, 2.35, -6.94, 0x89c6e6, 5, 6)
  const bleed = lamp(0.16, 0.16, -0.03, 0xff2212, 0.76, 2.9)
  const red = lamp(-1.26, 2.54, 0.52, 0xff321f, 9, 3.36)
  lamp(1.69, 2.56, 0.51, 0xffbd87, 2.22, 3.82)
  lamp(-5, 2.45, 1.56, 0xff4328, 2.45, 2.66)
  lamp(5, 2.45, 1.56, 0xff391e, 3.65, 3.16)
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
        doors[5 + entry.room] <= 0.001 &&
        (viewer.z < 2.85 || wingIndex(viewer.x) !== entry.room)
      const weight = outside ? 0 : 1 - T.MathUtils.smoothstep(range, l.distance + 1, l.distance + 5)
      entry.priority = (weight * l.intensity) / (1 + range * range)
    }
    ranked.sort((a, b) => b.priority - a.priority)
    for (let i = 0; i < lamps.length; i++) {
      const { source, priority } = ranked[i]
      const slot = lamps[i]
      slot.position.copy(source.position)
      slot.distance = source.distance
      slot.color.copy(source.color)
      slot.intensity = source.intensity * T.MathUtils.smoothstep(priority, 0, 0.028)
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
  const specks = new T.BufferGeometry()
  specks.setAttribute(
    'position',
    new T.Float32BufferAttribute(
      Array.from({ length: shadows ? 1000 : 240 }, () => [
        Math.random() * 8 - 4,
        Math.random() * 3.1 + 0.1,
        -Math.random() * 9.5 + 2.48,
      ]).flat(),
      3,
    ),
  )
  const dust = new T.Points(
    specks,
    new T.PointsMaterial({
      color: '#ffe3bb',
      size: 0.006,
      opacity: 0.105,
      transparent: true,
      depthWrite: false,
      blending: T.AdditiveBlending,
    }),
  )
  g.add(dust)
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
  function shadow(x: number, y: number, z: number, w: number, d: number) {
    const m = new T.Mesh(shadowGeo, shadowMat)
    m.position.set(x, y, z)
    m.rotation.x = -Math.PI / 2
    m.scale.set(w, d, 1)
    g.add(m)
    return m
  }
  for (const x of [-1, 1]) {
    shadow(3.4 * x, 0.004, -2.8, 1.46, 2.81)
    shadow(3.14 * x, 0.004, -6.57, 2.34, 1.91)
    shadow(0.54 * x, 0.004, -5.72, 1.42, 1.77)
  }
  rooms.forEach((room, i) => wing.interiors[i].push(shadow(room.bed, 0.004, 5.85, 1.46, 2.81)))
  const feet = new Map(
    Array.from(actors.keys(), (id) => [
      id,
      [shadow(0, 0.005, 0, 0.35, 0.53), shadow(0, 0.005, 0, 0.35, 0.53), shadow(0, 0.003, 0, 1.09, 0.86)],
    ]),
  )
  const shade = items.map((m) => shadow(0, 0, 0, m.w * 1.9, m.d * 2.1))
  let currentLight = false,
    switched = 0,
    adapted = 0
  const foot = new T.Vector3()
  const placing = new Map<number, string>()
  const reflections = new Map<T.MeshStandardMaterial, number>()
  const previousDoors: number[] = []
  const previousPoses = new Map<string, Player>()
  const previousItems = props.map(() => ({
    position: new T.Vector3(),
    rotation: new T.Quaternion(),
    state: '',
  }))
  const itemRotation = new T.Quaternion()
  function frame(t: number, dt: number) {
    const s = latest()
    if (!s) return
    if (s.paused) return
    const controls = useSettings.getState()
    const me = locomotion.update(localPlayer(s, dt), dt, t, controls.motion),
      smooth = interpolated(s, me),
      boxes = solids(smooth.doors)
    const player = smooth.players.find((p) => p.warden && p.online)
    audioFrame(me, player, s.doors, s.light)
    storm.time.value = t
    wing.frame(t, !!s.keyOwner, s.unlocked, smooth.doors, me.x, me.z)
    animations.update(dt)
    fan.rotation.z = t * 2.05
    fan.rotation.x = 0.011 * Math.sin(t * 2.05)
    leaves.forEach((o, i) => {
      o.rotation.z = hinge(i, smooth.doors[i]).a
    })
    handles.forEach((o) => {
      o.rotation.y = -0.51 * Math.sin(Math.PI * smooth.doors[0])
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
    key.intensity = 4.8 + lit * 17
    hemi.intensity = 0.39 + adapted * 0.29
    night.intensity = 5.2 + Math.sin(t * 0.63) * 0.27
    desk.intensity = 3.65 + 0.09 * Math.sin(t * 12)
    red.intensity = 5.2 + Math.sin(t * 8) * 0.33 + (Math.sin(t * 3.37) > 0.987 ? -4.8 : 0)
    bleed.intensity = 0.25 + s.doors[0] * 1.3
    dust.position.set(Math.sin(t * 0.17) * 0.19, Math.sin(t * 0.28) * 0.12, Math.cos(t * 0.18) * 0.15)
    camera.position.set(me.x, locomotion.height, me.z)
    camera.rotation.set(me.pitch, me.yaw, locomotion.roll, 'YXZ')
    camera.fov = T.MathUtils.radToDeg(
      2 * Math.atan(Math.tan(T.MathUtils.degToRad(controls.fov + locomotion.fovKick) / 2) / camera.aspect),
    )
    camera.updateProjectionMatrix()
    camera.updateMatrixWorld()
    const view = hud.getState()
    const third = shoulder.update(camera, boxes, view.third, view.side, dt, smooth.players, me)
    placeLights(camera.position, smooth.doors)
    const ambient = me.z < 0.16 ? 0.14 + 0.32 * adapted : me.z > 3 ? 0.21 : 0.16
    scene.environmentIntensity = T.MathUtils.damp(scene.environmentIntensity, ambient, 5, dt)
    for (const [m, intensity] of reflections)
      m.envMapIntensity = (intensity * scene.environmentIntensity) / 0.46
    fill.intensity = third ? 0.76 : 0.082
    fill.distance = third ? 1.54 : 1.33
    fill.position.set(third ? -0.19 : -0.22, third ? 0.32 : 0.3, third ? -0.32 : -0.04)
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
        previousPoses.set(p.id, { ...p })
        changed = true
      }
      if (!p.flash || !p.online || p.escaped || p.caught || !wing.visible(p.x, p.z)) continue
      const distance = p.id === id ? -1 : Math.hypot(p.x - me.x, p.z - me.z)
      if (distance < nearest) {
        nearest = distance
        selected = p.id
      }
    }
    for (const item of smooth.items) {
      const prev = previousItems[item.id]
      if (
        prev.state !== item.state ||
        prev.position.distanceToSquared(item) > 0.0004 ||
        prev.rotation.angleTo(itemRotation.fromArray(item.rot)) > 0.06
      ) {
        prev.position.copy(item)
        prev.rotation.fromArray(item.rot)
        prev.state = item.state
        changed = true
      }
    }
    if (changed) key.shadow.needsUpdate = true
    for (const remote of smooth.players) {
      const local = remote.id === id,
        p = local ? me : remote
      const actor = actors.get(p.id)!
      if (!local && !wing.visible(p.x, p.z)) {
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
      const stress = player ? Math.max(0, 1 - Math.hypot(p.x - player.x, p.z - player.z) / 5) : 0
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
        carried,
        locomotion.height,
      )
      if (third && !local && ![eye(p), { ...p, y: p.y + 0.77 }].some((pt) => visible(eye(me), pt, boxes))) {
        actor.root.visible = false
      }
      feet.get(p.id)!.forEach((patch, i) => {
        patch.visible = actor.root.visible
        if (!patch.visible) return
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
      beams
        .get(p.id)
        ?.frame(
          p,
          dt,
          boxes,
          controls.beams,
          p.warden ? gear.torch : gear.phone,
          camera.position,
          selected === p.id,
          changed,
        )
    }
    for (const i of smooth.items) {
      const m = props[i.id],
        spec = items[i.id]
      const owner = i.owner || placing.get(i.id)
      m.visible = !!owner || (i.state !== 'HIDDEN' && wing.visible(i.x, i.z))
      const glint =
        i.state === 'EXPOSED'
          ? 0.008 + 0.027 * Math.pow(Math.max(0, Math.sin(t * 1.87 + i.id * 1.74)), 20)
          : 0.004
      m.traverse((child) => {
        if (child instanceof T.Mesh && child.material instanceof T.MeshStandardMaterial)
          child.material.emissiveIntensity = glint
      })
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
        const y = i.y - spec.h / 2
        sh.position.set(
          i.x,
          y > 0.815 ? 0.84 : y > 0.615 && (i.z > 3 || Math.abs(i.x) > 2.68) ? 0.637 : 0.004,
          i.z,
        )
      }
    }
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
      shadowMat.dispose()
      shadowGeo.dispose()
      specks.dispose()
      dust.material.dispose()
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
  useFrame(({ clock }, dt) => world.frame(clock.elapsedTime, Math.min(0.065, dt)))
  return <primitive object={world.group} dispose={null} />
}
function NormalBudget({ economy }: { economy: boolean }) {
  const { normalPass, composer } = useContext(EffectComposerContext)
  useFrame(() => {
    if (normalPass) normalPass.enabled = !economy
    // EffectGroup adds a final copy pass. Encode its linear output for the display.
    const last = composer.passes.at(-1)
    if (last instanceof CopyPass && last.fullscreenMaterial instanceof CopyMaterial) {
      const m = last.fullscreenMaterial
      if (!m.defines.COLOR_SPACE_CONVERSION) {
        m.defines.COLOR_SPACE_CONVERSION = '1'
        m.needsUpdate = true
      }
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
      <Vignette offset={0.19} darkness={0.72} />
      {s.grain ? <Noise opacity={0.027} blendFunction={BlendFunction.SOFT_LIGHT} /> : <></>}
    </EffectComposer>
  )
}
function Scale() {
  const [economy, setEconomy] = useState(false)
  const s = useSettings(),
    { setDpr } = useThree(),
    stats = useRef({ duration: 0, count: 0, scale: 1 })
  useEffect(() => {
    stats.current = { duration: 0, count: 0, scale: 1 }
    setEconomy(false)
    setDpr(s.resolution / 100)
  }, [s.resolution, setDpr])
  useFrame((_, dt) => {
    const a = stats.current
    a.duration += Math.min(0.2, dt)
    a.count++
    if (a.duration < 1.6 || a.count < 12) return
    const fps = a.count / a.duration
    // Long shader compiles can slow the first interval. Wait for a second
    // slow interval before suspending expensive full-screen passes.
    if (fps < 32 && a.scale < 0.9) setEconomy(true)
    if (fps > 57 && a.scale >= 0.99) setEconomy(false)
    const scale = T.MathUtils.clamp(
      a.scale + (fps < 30 ? -0.18 : fps < 44 ? -0.08 : fps > 57 ? 0.04 : 0),
      0.59,
      1,
    )
    if (scale !== a.scale) {
      a.scale = scale
      setDpr(Math.max(0.5, (s.resolution / 100) * scale))
    }
    a.count = a.duration = 0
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

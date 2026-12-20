import * as T from 'three'
import { clone } from 'three/addons/utils/SkeletonUtils.js'
import { type Player, clamp, type Point } from '../../../shared/game'
import { type Box, hinge, rocker } from '../../../shared/scene'
import { models } from './assets'
import { useSettings } from '../stores/settings'
import { fitPack } from './characters/Pack'
import { Portrait } from './characters/Portrait'
import { Holding } from './firstPerson/Holding'
import { orient, solve } from './animation/TwoBone'

export function characterKey(p: Player) {
  return p.warden ? 'warden' : p.skin % 2 ? 'saboteur' : 'hosteler'
}
export class Actor {
  root = new T.Group()
  body: T.Object3D
  mixer: T.AnimationMixer
  clips: T.AnimationClip[]
  action?: T.AnimationAction
  portrait: Portrait
  pack?: ReturnType<typeof fitPack>
  holding: Holding
  meshes: { mesh: T.SkinnedMesh; full: number; cropped: number }[] = []
  bones = new Map<string, T.Object3D>()
  reset: ((save: boolean) => void)[] = []
  crouch = 0
  yaw?: number
  constructor(p: Player, detail = true) {
    const model = models[characterKey(p)]
    this.body = clone(model.scene)
    this.clips = model.animations
    this.root.add(this.body)
    this.body.updateMatrixWorld(true)
    this.portrait = new Portrait(p, this.body, useSettings.getState().textures === 2)
    let skin!: T.MeshStandardMaterial
    const role = p.warden ? 2 : p.skin % 2
    const eyeHeight = [1.643, 1.621, 1.666][role]
    this.body.traverse((o) => {
      if (o instanceof T.Bone) {
        this.bones.set(o.name, o)
        const q = o.quaternion.clone(),
          v = o.position.clone()
        this.reset.push((save) => {
          if (save) {
            q.copy(o.quaternion)
            v.copy(o.position)
          } else {
            o.quaternion.copy(q)
            o.position.copy(v)
          }
        })
      }
      if (!(o instanceof T.SkinnedMesh)) return
      // The replacement head is attached directly to the animated Head joint.
      if (/^(face|eye|iris|hair)/.test(o.material.name)) {
        o.visible = false
        return
      }
      o.castShadow = o.receiveShadow = true
      // The mesh sits in the actor's Y-up scene. Bound all clips without CPU skinning every vertex.
      o.boundingSphere = new T.Sphere(new T.Vector3(0, 0.94, 0), 1.27)
      o.frustumCulled = true
      if (o.material.name === 'skin') skin = o.material
      // Replace only the old rigid phalanges, palm and built-in torch. Keep weighted sleeve and forearm.
      const geo = o.geometry,
        index = geo.index!,
        joints = geo.getAttribute('skinIndex'),
        pos = geo.getAttribute('position')
      const head: number[] = [],
        body: number[] = []
      for (let k = 0; k < index.count; k += 3) {
        const a = index.getX(k),
          bone = o.skeleton.bones[joints.getX(a)].name
        // The old watch case, face and band were all rigid on the left forearm.
        if (/^Forearm\.?L$/.test(bone) && /^(strap|steel|iron|linen)$/.test(o.material.name)) continue
        if (bone === 'Head') {
          const oldEar =
            Math.abs(pos.getX(a)) > 0.061 && pos.getY(a) > -0.04 && pos.getZ(a) > eyeHeight - 0.054
          if (o.material.name !== 'skin' || pos.getZ(a) > eyeHeight - 0.045 || oldEar) continue
        }
        if (
          !p.warden &&
          bone === 'Chest' &&
          (o.material.name === 'strap' ||
            (o.material.name === 'cloth' && pos.getY(a) > 0.163) ||
            (o.material.name === 'iron' && pos.getY(a) < -0.12))
        )
          continue
        if (o.material.name === 'skin' && Math.abs(pos.getX(a)) > 0.152 && pos.getZ(a) < 1.226) continue
        if (/^(Index|Thumb|Little|Ring|Middle)/.test(bone)) continue
        if (
          /^Hand/.test(bone) &&
          (o.material.name !== 'skin' || pos.getZ(a) < 0.84 || geo.getAttribute('skinWeight').getX(a) > 0.999)
        )
          continue
        const hide =
          /^(Head|Neck)/.test(bone) ||
          (pos.getZ(a) > 1.47 && Math.abs(pos.getX(a)) < 0.156 && !/UpperArm|Clavicle/.test(bone)) ||
          (/Chest/.test(bone) && pos.getY(a) > 0.09)
        ;(hide ? head : body).push(a, index.getX(k + 1), index.getX(k + 2))
      }
      if (!body.length && !head.length) {
        o.visible = false
        return
      }
      if (head.length || body.length !== index.count) {
        o.geometry = geo.clone()
        o.geometry.setIndex(body.concat(head))
        this.meshes.push({ mesh: o, full: body.length + head.length, cropped: body.length })
      }
    })
    if (!p.warden) this.pack = fitPack(this.body, this.portrait.spring)
    this.mixer = new T.AnimationMixer(this.body)
    this.holding = new Holding(this.body, skin, detail)
    this.holding.mount(this.root)
    if (!p.warden) {
      const n = p.skin % 5
      this.body.scale.set([0.96, 1, 0.995, 0.94, 1.04][n], [0.975, 1.02, 0.994, 1.033, 0.96][n], 1)
    }
  }
  frame(
    p: Player,
    time: number,
    dt: number,
    id: number,
    boxes: Box[],
    doors: number[],
    first = false,
    inspect = false,
    alarm = 0,
    motion = true,
    stage?: T.Vector3,
    item?: Point,
    cameraHeight?: number,
  ) {
    if (this.pack) this.pack.mesh.visible = !first
    this.portrait.head.visible = !first
    this.root.visible = p.online && !p.escaped
    if (!this.root.visible) return
    const t = time * 0.001,
      // Hold the peek pose instead of replaying the reach on each AI update.
      age =
        p.action === 'Peek_through_door' && p.id === 'ai'
          ? Math.min(535, time - p.actionAt)
          : time - p.actionAt,
      speed = Math.hypot(p.vx, p.vz),
      moving = speed > 0.19
    const action = age >= 0 && age < 760 ? p.action : ''
    const base = p.warden
      ? moving
        ? 'Heavy_walk'
        : p.flash
          ? 'Flashlight_scan'
          : 'Suspicious_idle'
      : p.caught
        ? 'Frightened'
        : p.crouch
          ? moving
            ? 'Crouch_walk'
            : 'Crouch'
          : moving
            ? speed > 2.85
              ? 'Run'
              : 'Walk'
            : alarm > 0.55
              ? 'Nervous_idle'
              : 'Idle_breathing'
    const interaction = this.clips.find((c) => c.name === action && !moving)
    const clip = interaction || this.clips.find((c) => c.name === base)!
    for (const reset of this.reset) reset(false)
    if (this.action?.getClip() !== clip) {
      this.action?.fadeOut(0.16)
      this.action = this.mixer.clipAction(clip).reset().fadeIn(0.16).play()
    }
    const a = this.action
    const gait = p.gait ?? 0
    const walking = /walk|Run/i.test(clip.name)
    a.paused = walking || clip.name === 'Crouch' || clip.name === action
    if (a.paused)
      a.time = clip.duration * (walking ? gait : clip.name === 'Crouch' ? 0.999 : clamp(age / 760, 0, 0.999))
    this.mixer.update(dt)
    for (const reset of this.reset) reset(true)
    for (const { mesh, full, cropped } of this.meshes) mesh.geometry.setDrawRange(0, first ? cropped : full)
    const lag = Math.sin(p.yaw - (this.yaw ?? p.yaw))
    const twist = first ? 0 : clamp(lag * Math.exp(-dt * 11), -0.34, 0.34)
    this.yaw = p.yaw - twist
    this.body.rotation.y = Math.PI + this.yaw
    this.body.position.set(p.x, p.y, p.z)
    this.crouch = T.MathUtils.damp(this.crouch, p.crouch ? 1 : 0, 13, dt)
    const bone = (n: string) => this.bones.get(n)!
    const head = bone('Head'),
      hips = bone('Hips')
    if (first) {
      const back = 0.123 + 0.155 * T.MathUtils.smoothstep(-p.pitch, 0.73, 1.37) + 0.059 * this.crouch
      this.body.position.x += Math.sin(p.yaw) * back
      this.body.position.z += Math.cos(p.yaw) * back
    }
    const lean = p.warden ? this.crouch : 0
    if (p.warden) {
      hips.position.y -= lean * 0.51
      bone('Spine').rotateX(lean * 0.84)
      bone('Chest').rotateX(0.31 * lean)
    }
    head.scale.set(1.04, 1.017, 1.035)
    head.position.y -= p.warden ? 0.034 : 0.016
    head.rotateY(twist * 0.62)
    bone('Chest').rotateY(twist * 0.38)
    head.rotateX(-p.pitch * 0.52 - lean * 0.37)
    if (p.warden && lean > 0.02) bone('UpperArmL').rotateX(0.76 * lean)
    this.portrait.update(t, dt, p, alarm)
    this.body.updateMatrixWorld(true)
    // Solve the supporting legs in the horizontal travel direction, independent of gaze.
    if (walking || this.crouch > 0.02) {
      const yaw = new T.Quaternion().setFromAxisAngle(new T.Vector3(0, 1, 0), p.yaw)
      for (const side of ['L', 'R']) {
        const foot = bone('Foot' + side)
        const phase = (gait + (side === 'L' ? 0 : 0.5)) % 1
        const stride = p.crouch ? 0.47 : speed > 2.85 ? 0.94 : 0.77
        const along = (phase < 0.5 ? 0.5 - 2 * phase : -0.5 * Math.cos((phase - 0.5) * Math.PI * 2)) * stride
        const lift = (speed > 2.85 ? 0.18 : 0.086) * Math.max(0, -Math.sin(phase * 2 * Math.PI))
        const point = new T.Vector3(
          (side === 'L' ? -1 : 1) * (0.122 + 0.043 * this.crouch),
          0.099 + (walking ? lift : 0),
          0,
        )
          .applyQuaternion(yaw)
          .add(this.body.position)
        if (walking) point.addScaledVector(new T.Vector3(p.vx, 0, p.vz).normalize(), along)
        for (const b of boxes) {
          const top = b.y + b.h / 2
          if (
            top > p.y + 0.01 &&
            top < p.y + 0.105 &&
            Math.abs(point.x - b.x) < b.w / 2 &&
            Math.abs(point.z - b.z) < b.d / 2
          )
            point.y = Math.max(point.y, top + 0.098)
        }
        const normal = foot.getWorldQuaternion(new T.Quaternion())
        solve(foot, point, new T.Vector3(side === 'L' ? -0.13 : 0.13, 0, -1).applyQuaternion(yaw))
        orient(foot, normal)
      }
    }
    let target = stage
    if (lean > 0.02 && !stage)
      target = new T.Vector3(-0.24, 0.43, -0.45)
        .applyAxisAngle(new T.Vector3(0, 1, 0), p.yaw)
        .add(this.body.position)
    if (action === 'Switch_light') target = new T.Vector3().copy(rocker)
    if (/^Open_|Peek/.test(action) && p.targetId !== undefined) {
      const i = p.targetId,
        b = hinge(i, doors[i]),
        locker = i > 0 && i < 5
      const x = locker ? (i % 2 ? 1 : -1) * 0.24 : i === 0 ? 0.5 : -0.33
      const side = Math.sign((p.x - b.x) * Math.sin(b.a) + (p.z - b.z) * Math.cos(b.a))
      target = new T.Vector3(x, locker ? 1.14 : 1.09, locker ? 0.07 : 0.14 * side)
        .applyAxisAngle(new T.Vector3(0, 1, 0), b.a)
        .add(new T.Vector3(b.x, 0, b.z))
    }
    const reach = stage ? 1 : lean > 0.02 ? lean : Math.sin(Math.PI * clamp(age / 760, 0, 1))
    const path =
      action === 'Hide_object'
        ? T.MathUtils.smoothstep(age, 0, 385)
        : action === 'Pick_up'
          ? 1 - T.MathUtils.smoothstep(age, 0, 335)
          : 0
    this.holding.update(
      p,
      dt,
      t,
      id,
      boxes,
      inspect,
      motion,
      target,
      reach,
      item,
      path,
      first,
      alarm,
      cameraHeight,
    )
  }
  dispose() {
    this.mixer.stopAllAction()
    this.mixer.uncacheRoot(this.body)
    this.portrait.dispose()
    this.pack?.dispose()
    this.holding.dispose()
    for (const m of this.meshes) m.mesh.geometry.dispose()
    this.body.traverse((o) => {
      if (o instanceof T.SkinnedMesh) o.skeleton.dispose()
    })
  }
}

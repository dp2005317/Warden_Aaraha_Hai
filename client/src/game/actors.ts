import { gearDetail } from './graphics/Detail'
import { fitFootwear, tailorLegs } from './characters/Footwear'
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

const _up = new T.Vector3(0, 1, 0)
const _dir = new T.Vector3()
const _local = new T.Vector3()
const _travel = new T.Vector3()
const _point = new T.Vector3()
const _lat = new T.Vector3()
const _pole = new T.Vector3()
const _target = new T.Vector3()
const _yaw = new T.Quaternion()
const _yawInv = new T.Quaternion()
const _normal = new T.Quaternion()
const _shoe = new T.Quaternion()
const _euler = new T.Euler()

export function characterKey(p: Player) {
  return p.warden ? 'warden' : p.skin % 2 ? 'saboteur' : 'hosteler'
}
export class Actor {
  root = new T.Group()
  body: T.Object3D
  mixer: T.AnimationMixer
  clips: T.AnimationClip[]
  private clipMap: Map<string, T.AnimationClip>
  action?: T.AnimationAction
  portrait: Portrait
  setGearDistance: (metres: number) => void
  private footwear: ReturnType<typeof fitFootwear>
  private travel = new T.Vector3()
  private walkWeight = 0
  private runWeight = 0
  pack?: ReturnType<typeof fitPack>
  holding: Holding
  meshes: { mesh: T.SkinnedMesh; full: number; cropped: number }[] = []
  bones = new Map<string, T.Object3D>()
  private hipsBone!: T.Object3D
  private spineBone!: T.Object3D
  private chestBone!: T.Object3D
  private headBone!: T.Object3D
  private upperArmLBone?: T.Object3D
  reset: ((save: boolean) => void)[] = []
  crouch = 0
  yaw?: number
  private breathing = Math.random() * Math.PI * 2
  constructor(p: Player, detail = true) {
    const model = models[characterKey(p)]
    this.body = clone(model.scene)
    this.clips = model.animations
    this.clipMap = new Map(this.clips.map((c) => [c.name, c]))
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
        if (/^Foot/.test(bone) && !/^(denim|khaki)$/.test(o.material.name)) continue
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
      const trousers = /^(denim|khaki)$/.test(o.material.name)
      if (trousers || head.length || body.length !== index.count) {
        o.geometry = geo.clone()
        if (trousers) tailorLegs(o.geometry)
        o.geometry.setIndex(body.concat(head))
        this.meshes.push({ mesh: o, full: body.length + head.length, cropped: body.length })
      }
    })
    this.hipsBone = this.bones.get('Hips')!
    this.spineBone = this.bones.get('Spine')!
    this.chestBone = this.bones.get('Chest')!
    this.headBone = this.bones.get('Head')!
    this.upperArmLBone = this.bones.get('UpperArmL')
    this.footwear = fitFootwear(this.body, p.warden)
    if (!p.warden) this.pack = fitPack(this.body, this.portrait.spring)
    this.mixer = new T.AnimationMixer(this.body)
    this.holding = new Holding(this.body, skin, detail)
    this.holding.mount(this.root)
    const parts: T.Mesh[] = this.holding.hands.map((h) => h.mesh)
    this.pack?.mesh.traverse((o) => {
      if (o instanceof T.Mesh) parts.push(o)
    })
    for (const foot of this.footwear.feet) parts.push(foot.shoe)
    this.setGearDistance = gearDetail(parts, !detail)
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
    viewer?: T.Vector3,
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
    const interaction = !moving && action ? this.clipMap.get(action) : undefined
    const clip = interaction || this.clipMap.get(base)!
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
    const head = this.headBone,
      hips = this.hipsBone,
      spine = this.spineBone,
      chest = this.chestBone
    if (first) {
      const back = 0.123 + 0.155 * T.MathUtils.smoothstep(-p.pitch, 0.73, 1.37) + 0.059 * this.crouch
      this.body.position.x += Math.sin(p.yaw) * back
      this.body.position.z += Math.cos(p.yaw) * back
    }
    const pulse = gait * Math.PI * 2
    this.walkWeight = T.MathUtils.damp(this.walkWeight, walking ? 1 : 0, walking ? 17 : 13, dt)
    this.runWeight = T.MathUtils.damp(this.runWeight, T.MathUtils.smoothstep(speed, 2.6, 3.94), 11, dt)
    if (moving) {
      _dir.set(p.vx / speed, 0, p.vz / speed)
      if (this.travel.lengthSq() < 0.01 || this.walkWeight < 0.06) this.travel.copy(_dir)
      else this.travel.lerp(_dir, 1 - Math.exp(-dt * 24))
    }
    _yaw.setFromAxisAngle(_up, this.yaw)
    _yawInv.copy(_yaw).invert()
    _local.copy(this.travel).applyQuaternion(_yawInv)
    const sway = Math.sin(pulse) * this.walkWeight
    const drive = this.walkWeight * (1 - 0.45 * this.crouch)
    // Transfer weight over the planted side. Head counter-rotation keeps sight level.
    hips.position.x += sway * 0.016
    hips.position.y -= drive * (0.011 + 0.013 * Math.cos(pulse * 2))
    hips.rotateY(0.048 * Math.cos(pulse) * drive)
    chest.rotateY(-0.082 * Math.cos(pulse) * drive)
    const bank = -0.029 * sway + _local.x * drive * 0.069
    spine.rotateZ(bank)
    if (action === 'Stagger' || action === 'Push') {
      const recoil = Math.sin(Math.PI * Math.sqrt(age / 760))
      spine.rotateX((action === 'Stagger' ? -0.31 : 0.17) * recoil)
      chest.rotateZ((action === 'Stagger' ? 0.22 : -0.13) * recoil)
    }
    head.rotateZ(-0.74 * bank)
    const lean = p.warden ? this.crouch : 0
    if (p.warden) {
      hips.position.y -= lean * 0.51
      spine.rotateX(lean * 0.84)
      chest.rotateX(0.31 * lean)
    }
    head.scale.set(1.04, 1.017, 1.035)
    head.position.y -= p.warden ? 0.034 : 0.016
    head.rotateY(twist * 0.62)
    chest.rotateY(twist * 0.38)
    head.rotateX(-p.pitch * 0.52 - lean * 0.37)
    if (p.warden && lean > 0.02 && this.upperArmLBone) this.upperArmLBone.rotateX(0.76 * lean)
    // The existing walk clips own the stride. Layer a small independent
    // breathing cycle only onto resting poses, including crouched idles.
    const exertion = Math.max(alarm, 1 - p.stamina / 100)
    this.breathing += dt * (1.7 + exertion * 1.95)
    if (!first && !action) {
      const rest = 1 - T.MathUtils.smoothstep(speed, 0.12, 1.62)
      const rise = rest * Math.sin(this.breathing) * (0.007 + 0.009 * exertion)
      chest.rotateX(rise)
      head.rotateX(-0.46 * rise)
      head.rotateZ(rest * 0.011 * Math.sin(0.72 * this.breathing))
    }
    this.body.updateMatrixWorld(true)
    this.portrait.update(t, dt, p, alarm, viewer)
    // One contact per half-cycle. Keep the stance flat, then roll off the
    // ball of the foot and lead the next landing with the heel.
    const stride = T.MathUtils.lerp(0.77 + 0.17 * this.runWeight, 0.47, this.crouch)
    const sideStep = Math.abs(_local.x)
    const forward = -_local.z
    _travel.copy(this.travel).multiplyScalar(stride * this.walkWeight)
    const weight = Math.max(this.walkWeight, this.crouch)
    const step = T.MathUtils.smoothstep
    if (weight > 0.002)
      this.footwear.feet.forEach(({ bone: foot, bind }, i) => {
        const phase = (gait + i * 0.5) % 1
        const sign = i ? 1 : -1
        const swing = Math.max(0, -Math.sin(phase * 2 * Math.PI))
        const along = phase < 0.5 ? 0.5 - 2 * phase : -0.5 * Math.cos((phase - 0.5) * Math.PI * 2)
        const push = step(phase, 0.37, 0.55) * (1 - step(phase, 0.55, 0.79))
        const land = step(phase, 0.78, 0.96) + 1 - step(phase, 0, 0.105)
        const roll =
          forward *
          ((0.204 + this.runWeight * 0.16) * land - (0.39 + this.runWeight * 0.24) * push) *
          (1 - 0.64 * this.crouch) *
          this.walkWeight
        const lift = (0.066 + 0.073 * this.runWeight) * swing * (1 - 0.44 * this.crouch) * this.walkWeight
        const pivot = Math.max(0.073 * Math.sin(roll), -0.186 * Math.sin(roll)) - 0.098 * (1 - Math.cos(roll))
        _point
          .set(sign * (0.125 + 0.04 * this.crouch + 0.025 * sideStep * drive), 0.098 + pivot + lift, 0)
          .applyQuaternion(_yaw)
          .add(this.body.position)
          .addScaledVector(_travel, along)
        // Bound cross-steps on strafes so the swinging leg passes outside the knee.
        const lateral = sign * _local.x * along * stride * this.walkWeight
        if (lateral < -0.088) _point.add(_lat.set(sign * (-0.088 - lateral), 0, 0).applyQuaternion(_yaw))
        for (const b of boxes) {
          const top = b.y + b.h / 2
          if (
            top > p.y + 0.01 &&
            top < p.y + 0.105 &&
            Math.abs(_point.x - b.x) < b.w / 2 &&
            Math.abs(_point.z - b.z) < b.d / 2
          )
            _point.y = Math.max(_point.y, top + 0.098 + lift + pivot)
        }
        foot.getWorldQuaternion(_normal)
        _euler.set(roll, Math.PI + this.yaw! - sign * 0.065 - _local.x * 0.19 * drive, 0, 'YXZ')
        _shoe.setFromEuler(_euler).multiply(bind)
        const blend = step(weight, 0, 0.68)
        _pole.set(sign * 0.13, 0, -1).applyQuaternion(_yaw)
        solve(foot, _point, _pole, blend)
        orient(foot, _normal.slerp(_shoe, blend))
      })
    let target = stage
    if (lean > 0.02 && !stage)
      target = _target
        .set(-0.24, 0.43, -0.45)
        .applyAxisAngle(_up, p.yaw)
        .add(this.body.position)
    if (action === 'Pick_up' && id < 0 && item) {
      const side = Math.sin((age / 760 - 0.5) * Math.PI) * 0.14
      target = _target.set(side, 0.02, 0).applyQuaternion(_yaw).add(item)
    }
    if (action === 'Push') {
      target = _target
        .set(0.13, p.crouch ? 0.97 : 1.46, -0.69)
        .applyQuaternion(_yaw)
        .add(p)
    }
    if (action === 'Switch_light') target = _target.copy(rocker)
    if (/^Open_|Peek/.test(action) && p.targetId !== undefined) {
      const i = p.targetId,
        b = hinge(i, doors[i]),
        locker = i > 0 && i < 5
      const x = locker ? (i % 2 ? 1 : -1) * 0.24 : i === 0 ? 0.5 : -0.33
      const side = Math.sign((p.x - b.x) * Math.sin(b.a) + (p.z - b.z) * Math.cos(b.a))
      target = _target
        .set(x, locker ? 1.14 : 1.09, locker ? 0.07 : 0.14 * side)
        .applyAxisAngle(_up, b.a)
        .add(_lat.set(b.x, 0, b.z))
    }
    const reach =
      action === 'Push'
        ? T.MathUtils.smoothstep(age, 0, 105) * (1 - T.MathUtils.smoothstep(age, 170, 520))
        : stage
          ? 1
          : lean > 0.02
            ? lean
            : Math.sin(Math.PI * clamp(age / 760, 0, 1))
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
    this.footwear.dispose()
    this.pack?.dispose()
    this.holding.dispose()
    for (const m of this.meshes) m.mesh.geometry.dispose()
    this.body.traverse((o) => {
      if (o instanceof T.SkinnedMesh) o.skeleton.dispose()
    })
  }
}

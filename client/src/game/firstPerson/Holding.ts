import * as T from 'three'
import { items, ray, type Box } from '../../../../shared/scene'
import { eye, type Player, type Point } from '../../../../shared/game'
import { buildHand, grips } from './Hand'
import { solve, orient } from '../animation/TwoBone'
import { latest, serverTime } from '../../stores/session'
import { models } from '../assets'

const _up = new T.Vector3(0, 1, 0)
const _zAxis = new T.Vector3(0, 0, 1)
const _origin = new T.Vector3()
const _target = new T.Vector3()
const _error = new T.Vector3()
const _slope = new T.Vector3()
const _v = new T.Vector3()
const _to = new T.Vector3()
const _lower = new T.Vector3()
const _rest = new T.Vector3()
const _delta = new T.Vector3()
const _pole = new T.Vector3()
const _at = new T.Vector3()
const _tmp = new T.Vector3()
const _shoulder = new T.Vector3()
const _wanted = new T.Vector3()
const _strap = new T.Vector3()
const _guard = new T.Vector3()
const _elbow = new T.Vector3()
const _pos = new T.Vector3()
const _aim = new T.Quaternion()
const _yaw = new T.Quaternion()
const _yawInv = new T.Quaternion()
const _q = new T.Quaternion()
const _rot = new T.Quaternion()
const _qAux = new T.Quaternion()
const _qFlipY = new T.Quaternion().setFromAxisAngle(_up, Math.PI)
const _qTorchGrip = new T.Quaternion().setFromEuler(new T.Euler(-Math.PI / 2, 0, -1.12, 'ZXY'))
const _qTorchRest = new T.Quaternion().setFromEuler(new T.Euler(-0.99, Math.PI, 0))
const _qStrap = new T.Quaternion().setFromEuler(new T.Euler(1.48, 0.18, 0.45, 'YXZ'))
const _euler = new T.Euler()

export class Holding {
  private displayKey = ''
  private torchGlow: T.Mesh[] = []
  phone = models.student_phone.scene.clone()
  torch = models.warden_torch.scene.clone()
  display = new T.Mesh(new T.PlaneGeometry(0.071, 0.148), new T.MeshBasicMaterial())
  hands: ReturnType<typeof buildHand>[]
  grip = new T.Object3D()
  sockets: T.Object3D[]
  strap?: T.Object3D
  rest: T.Quaternion[]
  lag = new T.Vector3()
  velocity = new T.Vector3()
  lastYaw = 0
  lastPitch = 0
  stride = 0
  run = 0
  phoneLift = 0
  guard = 0
  private release = 0
  private strain = 0
  tuck = 0
  gripWidth = 1
  fingerCurl = [0.18, 0.18]
  last = -1
  raise = 0
  lower = 0
  closure = 0
  constructor(body: T.Object3D, skin: T.MeshStandardMaterial, detail: boolean) {
    const sculpt = detail ? (models.hand.scene.getObjectByName('Palm_Hand') as T.SkinnedMesh) : undefined
    this.hands = [buildHand(skin, detail, sculpt), buildHand(skin, detail, sculpt)]
    this.sockets = ['HandR', 'HandL'].map((n) => body.getObjectByName(n)!)
    this.strap = body.getObjectByName('GripStrap')
    this.rest = this.sockets.map((o) =>
      o
        .getWorldQuaternion(new T.Quaternion())
        .invert()
        .multiply(new T.Quaternion().setFromEuler(new T.Euler(-Math.PI / 2, 0, 0, 'YXZ'))),
    )
    this.hands[1].mesh.scale.x = -1
    for (const o of [this.phone, this.torch])
      o.traverse((n) => {
        if (n instanceof T.Mesh) n.castShadow = n.receiveShadow = true
      })
    this.torch.getObjectByName('World')?.traverse((o) => {
      if (o instanceof T.Mesh && o.material.name === 'glow') this.torchGlow.push(o)
    })
    const glass = document.createElement('canvas')
    glass.width = 256
    glass.height = 512
    this.display.material.map = new T.CanvasTexture(glass)
    this.display.material.map.colorSpace = T.SRGBColorSpace
    this.display.position.z = -0.0072
    this.display.rotation.y = Math.PI
    this.phone.add(this.display)
  }
  private updateDisplay(flash: boolean) {
    const state = latest()
    if (!state) return
    const seconds = Math.max(0, Math.ceil((state.ends - serverTime()) / 1000))
    const key = seconds + '/' + flash
    if (key === this.displayKey) return
    this.displayKey = key
    const map = this.display.material.map!
    const ctx = (map.image as HTMLCanvasElement).getContext('2d')!
    const gradient = ctx.createLinearGradient(0, 0, 180, 512)
    gradient.addColorStop(0, '#071522')
    gradient.addColorStop(0.73, '#2d1a19')
    gradient.addColorStop(1, '#100c0b')
    ctx.fillStyle = gradient
    ctx.fillRect(0, 0, 256, 512)
    ctx.fillStyle = '#fff'
    ctx.shadowColor = '#dc301c'
    ctx.shadowBlur = seconds <= 10 ? 12 : 0
    ctx.textAlign = 'center'
    ctx.font = '600 56px "Inter Variable", sans-serif'
    ctx.fillText(
      String(Math.floor(seconds / 60)).padStart(2, '0') + ':' + String(seconds % 60).padStart(2, '0'),
      128,
      178,
    )
    ctx.shadowBlur = 0
    ctx.font = '570 17px "Inter Variable", sans-serif'
    ctx.fillText(flash ? 'FLASHLIGHT ON' : 'FLASHLIGHT OFF', 128, 400)
    ctx.fillRect(87, 486, 82, 3)
    map.needsUpdate = true
  }
  mount(group: T.Group) {
    group.add(this.phone, this.torch, this.grip, ...this.hands.map((h) => h.mesh))
  }
  update(
    p: Player,
    dt: number,
    t: number,
    id: number,
    boxes: Box[],
    inspect: boolean,
    motion: boolean,
    contact?: T.Vector3,
    reach = 0,
    item?: Point,
    path = 0,
    first = false,
    stress = 0,
    cameraHeight?: number,
  ) {
    const type = p.warden ? 9 : id
    const mass = items[type]?.mass ?? 0.69
    this.strain = T.MathUtils.damp(this.strain, Math.max(stress, 1 - p.stamina / 100), 5, dt)
    if (type < 0 && this.last >= 0) this.release = 1
    this.release = T.MathUtils.damp(this.release, 0, 6.9, dt)
    const origin = _origin.copy(eye(p))
    if (first && cameraHeight !== undefined) origin.y = cameraHeight
    _euler.set(p.pitch, p.yaw, 0, 'YXZ')
    const aim = _aim.setFromEuler(_euler)
    const yaw = _yaw.setFromAxisAngle(_up, p.yaw)
    if (this.last !== type) {
      this.closure = 0
      this.last = type
      this.lastYaw = p.yaw
      this.lastPitch = p.pitch
    }
    this.closure = T.MathUtils.damp(this.closure, 1, 18 - 7 * mass, dt)
    this.raise = T.MathUtils.damp(this.raise, inspect && id >= 0 ? 1 : 0, 11, dt)
    const d = this.raise,
      phase = (p.gait ?? 0) * Math.PI * 2
    const turn = T.MathUtils.clamp(Math.sin(p.yaw - this.lastYaw) / Math.max(0.005, dt), -4, 4)
    const pitch = T.MathUtils.clamp((p.pitch - this.lastPitch) / Math.max(0.005, dt), -3, 3)
    this.lastPitch = p.pitch
    this.lastYaw = p.yaw
    const pace = Math.hypot(p.vx, p.vz)
    this.run = T.MathUtils.damp(this.run, motion ? T.MathUtils.smoothstep(pace, 2.5, 4.05) : 0, 11, dt)
    this.stride = T.MathUtils.damp(this.stride, motion ? Math.min(1, pace * 0.5) : 0, 13, dt)
    this.phoneLift = T.MathUtils.damp(this.phoneLift, p.flash ? 1 : 0, 16, dt)
    this.guard = T.MathUtils.damp(this.guard, first ? 1 : 0, 22, dt)
    const target = _target
      .set(p.vx, 0, p.vz)
      .applyQuaternion(_yawInv.copy(yaw).invert())
      .multiplyScalar(-0.008)
    target.x += turn * 0.012
    target.y = (0.006 + 0.004 * this.run) * Math.cos(phase * 2) * this.stride - 0.008 * pitch
    target.y += 0.0028 * Math.sin(2.3 * t) - 0.018 * this.run
    const breath = Math.sin(t * 2.31)
    target.x += 0.0038 * breath + this.stride * Math.sin(phase - 0.32) * (0.006 + this.run * 0.011)
    target.y += this.strain * (0.005 * breath + 0.0011 * Math.sin(t * 43.5))
    target.multiplyScalar(motion ? mass + 0.3 : 0)
    // Analytic critically damped wrist spring, stable across long and short frames.
    const rate = 23 - 5 * mass
    const decay = Math.exp(-rate * dt)
    _error.copy(this.lag).sub(target)
    _slope.copy(this.velocity).addScaledVector(_error, rate)
    this.lag
      .copy(target)
      .addScaledVector(_error, decay)
      .addScaledVector(_slope, dt * decay)
    this.velocity
      .copy(_slope)
      .multiplyScalar(1 - rate * dt)
      .addScaledVector(_error, -rate)
      .multiplyScalar(decay)
    this.lag.clampLength(0, 0.055)
    this.torch.visible = p.warden
    this.phone.visible = (p.flash || this.phoneLift > 0.04) && !p.warden
    if (p.warden) {
      for (let g = 0; g < this.torchGlow.length; g++) this.torchGlow[g].visible = p.flash
    }
    const place = (obj: T.Object3D, index: number, x: number, y: number, z: number) => {
      _v.set(x * this.gripWidth, y, z).add(this.lag).applyQuaternion(aim)
      if (item && index === id && path > 0) {
        // Guide the wrist toward the authoritative pickup or hiding point without stretching the arm.
        _to.copy(item).sub(origin).clampLength(0, 0.72)
        _v.lerp(_to, path)
      }
      const size = items[index]
      const pad = size ? Math.hypot(size.w, size.d, size.h) * 0.5 : index === 9 ? 0.15 : 0.091
      let scale = 1
      for (const b of boxes) scale = Math.min(scale, ray(origin, _v, b, pad + 0.01))
      // Lower obstructed props into the chest instead of centering the
      // retracted mesh over the crosshair. Re-sweep the lowered segment.
      if (scale < 0.82 && !path) {
        _lower
          .set(0, -0.38 * (1 - scale / 0.82), 0)
          .applyQuaternion(aim)
          .add(_v)
        let room = 1
        for (const b of boxes) room = Math.min(room, ray(origin, _lower, b, pad + 0.01))
        if (room >= scale - 0.04) {
          _v.copy(_lower)
          scale = room
        }
      }
      obj.position.copy(origin).addScaledVector(_v, Math.max(0, scale - 0.012))
      obj.quaternion.copy(aim)
    }
    if (type >= 0) {
      const object = p.warden ? this.torch : this.grip
      place(
        object,
        type,
        (type === 0 ? 0.108 : type === 2 ? 0 : type === 9 ? 0.212 : 0.184) * (1 - d * 0.76),
        -0.119 - 0.026 * mass + 0.089 * d - 0.115 * (1 - this.closure),
        type === 2 ? -0.485 : type === 9 ? -0.397 : -0.426 - 0.009 * d,
      )
      object.rotateZ(-this.lag.x * 1.38 - this.stride * 0.018 * Math.sin(phase))
      object.rotateX((type === 9 ? 0 : 0.065 + 0.17 * d) + this.lag.z * 1.4)
      object.rotateY(
        (type === 0 ? -0.33 + 0.58 * d : type === 9 ? 0.14 : -0.23 + 0.32 * d) +
          d * Math.sin(t * 1.34) * (type === 0 ? 0.115 : 0.27) +
          this.lag.x * 2,
      )
      if (p.warden) {
        object.rotateY(Math.PI)
        this.lower = T.MathUtils.damp(this.lower, !p.flash && !first && !p.crouch ? 1 : 0, 9, dt)
        if (this.lower > 0.001) {
          _rest
            .set(0.271, 0.879, -0.172 - 0.066 * Math.sin(phase) * Math.min(1, pace))
            .applyQuaternion(yaw)
            .add(_tmp.set(p.x, p.y, p.z))
          _delta.copy(_rest).sub(object.position)
          let room = this.lower
          for (const b of boxes) room = Math.min(room, ray(object.position, _delta, b, 0.15))
          object.position.addScaledVector(_delta, Math.max(0, room - 0.002))
          object.quaternion.slerp(_qAux.copy(yaw).multiply(_qTorchRest), this.lower)
        }
      }
    }
    if (this.phone.visible) {
      this.updateDisplay(p.flash)
      place(this.phone, 8, -0.169, -0.106 - 0.24 * (1 - this.phoneLift), -0.362)
      this.phone.rotateY(Math.PI + 0.41)
      this.phone.rotateX(-0.082 - 0.63 * (1 - this.phoneLift))
      this.phone.rotateZ(-0.085 + this.lag.x * 1.76)
    }
    for (let i = 0; i < 2; i++) {
      const hand = this.hands[i],
        wrist = this.sockets[i],
        sign = i ? -1 : 1
      const key = i ? (this.phone.visible ? 8 : type === 2 ? 2 : -1) : type
      wrist.getWorldQuaternion(_q).multiply(this.rest[i])
      _pole.set(0.63 * sign, -1, 0.35).applyQuaternion(yaw)
      let curl = 0.214 + 0.047 * this.strain + 0.023 * Math.sin(phase + i) * this.stride
      if (key >= 0) {
        const obj = key === 8 ? this.phone : key === 9 ? this.torch : this.grip
        const g = grips[key]
        _rot.copy(obj.quaternion)
        if (key >= 8) _rot.multiply(_qFlipY)
        _at.set(sign * g.x, g.y, 0).applyQuaternion(_rot).add(obj.position)
        if (key === 9) {
          // Stack the four fingers along the torch barrel, thumb nearest the switch.
          _rot.multiply(_qTorchGrip)
        } else if (key === 2) {
          _at.add(_tmp.set(sign * 0.051, -0.011, 0.086).applyQuaternion(_rot))
          _euler.set(-0.31, 0.51 * sign, -0.94 * sign, 'YXZ')
          _rot.multiply(_qAux.setFromEuler(_euler))
        } else {
          _rot.multiply(_qAux.setFromAxisAngle(_zAxis, g.roll * sign))
        }
        if (key !== 2)
          _at.add(_tmp.set(sign * (g.r + 0.018), 0, key === 9 ? 0.063 : 0.071).applyQuaternion(_rot))
        wrist.parent!.parent!.getWorldPosition(_shoulder)
        _wanted.copy(_at).sub(_shoulder)
        const stretch = _wanted.length() - 0.555
        if (stretch > 0 && (i === 0 || key === 8)) {
          _wanted.normalize().multiplyScalar(-stretch)
          const radius = items[key]
            ? Math.hypot(items[key].w, items[key].d, items[key].h) / 2
            : key === 9
              ? 0.15
              : 0.091
          let room = 1
          for (const box of boxes) room = Math.min(room, ray(obj.position, _wanted, box, radius))
          _wanted.multiplyScalar(Math.max(0, room - 0.002))
          _at.add(_wanted)
          obj.position.add(_wanted)
        }
        solve(wrist, _at, _pole)
        _q.copy(_rot)
        curl =
          g.curl *
          (key >= 8 ? 1 : 0.28 + 0.72 * this.closure) *
          (p.action === 'Hide_object' ? 1 - 0.48 * path : 1)
      } else if (contact && i === (p.warden ? 1 : 0)) {
        const pointing = p.action === 'Switch_light'
        _at
          .set(sign * (pointing ? 0 : 0.034), 0, pointing ? 0.158 : 0.079)
          .applyQuaternion(yaw)
          .add(contact)
        solve(wrist, _at, _pole, reach)
        _q.slerp(yaw, reach)
        curl = p.action === 'Push' ? 0.07 : 0.19 + reach * 0.74
      }
      if (key < 0 && !p.warden && !(contact && i === 0) && !p.caught) {
        // Present a low, asymmetric guard when unencumbered. Ease the free arm
        // back into its walk cycle while carrying or when looking at the feet.
        const both = type === -1 && !p.flash
        const weight =
          (both ? 1 : Math.max(0, stress - 0.4)) * (1 - T.MathUtils.smoothstep(-p.pitch, 0.72, 1.27))
        if (!first && !i && both && !p.crouch && this.strap) {
          // Use the moving chest transform, including the player's height and turn.
          this.strap.getWorldPosition(_strap)
          const blend = 1 - T.MathUtils.smoothstep(pace, 0.5, 3.2)
          _strap.add(_tmp.set(0.038, -0.105, -0.064).applyQuaternion(yaw))
          solve(wrist, _strap, _pole, blend)
          _q.slerp(_qAux.copy(yaw).multiply(_qStrap), blend)
          curl += 0.69 * blend
        }
        if (weight > 0 && this.guard > 0.01) {
          const stride = this.stride * Math.sin(phase - 0.28) * sign
          const breath = motion ? 0.004 * Math.sin(t * 2.31 + i * 0.91) : 0
          const lift = (0.016 + 0.047 * this.run) * stride
          const raise = weight * this.guard
          _guard
            .set(
              sign * (0.221 + 0.013 * i + 0.015 * stride - 0.024 * this.run),
              -0.282 +
                0.064 * this.run -
                0.016 * i +
                0.048 * this.strain +
                breath +
                lift -
                0.013 * this.run -
                0.067 * this.tuck,
              -0.338 -
                (0.028 + 0.034 * this.run) * stride +
                0.012 * i +
                0.048 * this.tuck -
                (!i ? 0.082 * this.release : 0),
            )
            .add(this.lag)
            .applyQuaternion(aim)
          let room = 1
          for (const b of boxes) room = Math.min(room, ray(origin, _guard, b, 0.106))
          _guard.multiplyScalar(room).add(origin)
          solve(wrist, _guard, _pole, raise)
          _euler.set(
            0.5 - 0.092 * i + 0.105 * stress + 0.065 * stride + 0.085 * this.run,
            sign * (0.33 + 0.15 * i - 0.06 * stride),
            sign * (0.65 + 0.54 * i - 0.23 * stress - 0.28 * this.run + 0.038 * stride),
            'YXZ',
          )
          _rot.copy(aim).multiply(_qAux.setFromEuler(_euler))
          _q.slerp(_rot, raise)
          curl += raise * (0.136 + 0.056 * i - 0.158 * stress + 0.42 * this.run + 0.026 * stride + breath * 4)
        }
      }
      if (key < 0 && !i) curl *= 1 - this.release * 0.94
      hand.mesh.position.copy(wrist.getWorldPosition(_pos))
      hand.mesh.quaternion.copy(_q)
      wrist.parent!.getWorldPosition(_elbow).sub(hand.mesh.position).applyQuaternion(_qAux.copy(_q).invert())
      _elbow.x *= sign
      hand.forearm.quaternion.setFromUnitVectors(_zAxis, _elbow.normalize())
      orient(wrist, _qAux.copy(_q).multiply(_rot.copy(this.rest[i]).invert()))
      this.fingerCurl[i] = T.MathUtils.damp(this.fingerCurl[i], curl, key < 0 ? 18 : 32, dt)
      hand.pose(
        this.fingerCurl[i],
        !!contact && !i && p.action === 'Switch_light' && key < 0,
        key,
        dt,
        motion ? t + i * 0.73 : 0,
      )
    }
  }
  dispose() {
    this.hands.forEach((h) => h.dispose())
    this.display.material.map?.dispose()
    this.display.material.dispose()
    this.display.geometry.dispose()
  }
}

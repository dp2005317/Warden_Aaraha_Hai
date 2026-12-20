import * as T from 'three'
import { items, ray, type Box } from '../../../../shared/scene'
import { eye, type Player, type Point } from '../../../../shared/game'
import { buildHand, grips } from './Hand'
import { solve, orient } from '../animation/TwoBone'
import { latest, serverTime } from '../../stores/session'
import { models } from '../assets'

export class Holding {
  private displayKey = ''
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
    const origin = new T.Vector3().copy(eye(p))
    if (first && cameraHeight !== undefined) origin.y = cameraHeight
    const aim = new T.Quaternion().setFromEuler(new T.Euler(p.pitch, p.yaw, 0, 'YXZ'))
    const yaw = new T.Quaternion().setFromAxisAngle(new T.Vector3(0, 1, 0), p.yaw)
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
    const target = new T.Vector3(p.vx, 0, p.vz).applyQuaternion(yaw.clone().invert()).multiplyScalar(-0.008)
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
    const error = this.lag.clone().sub(target)
    const slope = this.velocity.addScaledVector(error, rate)
    this.lag
      .copy(target)
      .addScaledVector(error, decay)
      .addScaledVector(slope, dt * decay)
    this.velocity
      .multiplyScalar(1 - rate * dt)
      .addScaledVector(error, -rate)
      .multiplyScalar(decay)
    this.lag.clampLength(0, 0.055)
    this.torch.visible = p.warden
    this.phone.visible = (p.flash || this.phoneLift > 0.04) && !p.warden
    const glow = this.torch.getObjectByName('World')
    if (glow && p.warden)
      glow.traverse((o) => {
        if (o instanceof T.Mesh && o.material.name === 'glow') o.visible = p.flash
      })
    const place = (obj: T.Object3D, index: number, x: number, y: number, z: number) => {
      const v = new T.Vector3(x * this.gripWidth, y, z).add(this.lag).applyQuaternion(aim)
      if (item && index === id && path > 0) {
        // Guide the wrist toward the authoritative pickup or hiding point without stretching the arm.
        const to = new T.Vector3().copy(item).sub(origin).clampLength(0, 0.72)
        v.lerp(to, path)
      }
      const size = items[index]
      const pad = size ? Math.hypot(size.w, size.d, size.h) * 0.5 : index === 9 ? 0.15 : 0.091
      let scale = 1
      for (const b of boxes) scale = Math.min(scale, ray(origin, v, b, pad + 0.01))
      // Lower obstructed props into the chest instead of centering the
      // retracted mesh over the crosshair. Re-sweep the lowered segment.
      if (scale < 0.82 && !path) {
        const lower = v.clone().add(new T.Vector3(0, -0.38 * (1 - scale / 0.82), 0).applyQuaternion(aim))
        let room = 1
        for (const b of boxes) room = Math.min(room, ray(origin, lower, b, pad + 0.01))
        if (room >= scale - 0.04) {
          v.copy(lower)
          scale = room
        }
      }
      obj.position.copy(origin).addScaledVector(v, Math.max(0, scale - 0.012))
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
          const rest = new T.Vector3(
            0.271,
            0.879,
            -0.172 - 0.066 * Math.sin(phase) * Math.min(1, Math.hypot(p.vx, p.vz)),
          )
            .applyQuaternion(yaw)
            .add(new T.Vector3(p.x, p.y, p.z))
          const delta = rest.sub(object.position)
          let room = this.lower
          for (const b of boxes) room = Math.min(room, ray(object.position, delta, b, 0.15))
          object.position.addScaledVector(delta, Math.max(0, room - 0.002))
          object.quaternion.slerp(
            yaw.clone().multiply(new T.Quaternion().setFromEuler(new T.Euler(-0.99, Math.PI, 0))),
            this.lower,
          )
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
      const q = wrist.getWorldQuaternion(new T.Quaternion()).multiply(this.rest[i])
      const pole = new T.Vector3(0.63 * sign, -1, 0.35).applyQuaternion(yaw)
      let curl = 0.214 + 0.047 * this.strain + 0.023 * Math.sin(phase + i) * this.stride
      if (key >= 0) {
        const obj = key === 8 ? this.phone : key === 9 ? this.torch : this.grip
        const g = grips[key]
        const rotation = obj.quaternion.clone()
        if (key >= 8) rotation.multiply(new T.Quaternion().setFromAxisAngle(new T.Vector3(0, 1, 0), Math.PI))
        const at = new T.Vector3(sign * g.x, g.y, 0).applyQuaternion(rotation).add(obj.position)
        if (key === 9) {
          // Stack the four fingers along the torch barrel, thumb nearest the switch.
          rotation.multiply(new T.Quaternion().setFromEuler(new T.Euler(-Math.PI / 2, 0, -1.12, 'ZXY')))
        } else if (key === 2) {
          at.add(new T.Vector3(sign * 0.051, -0.011, 0.086).applyQuaternion(rotation))
          rotation.multiply(
            new T.Quaternion().setFromEuler(new T.Euler(-0.31, 0.51 * sign, -0.94 * sign, 'YXZ')),
          )
        } else {
          rotation.multiply(new T.Quaternion().setFromAxisAngle(new T.Vector3(0, 0, 1), g.roll * sign))
        }
        if (key !== 2)
          at.add(new T.Vector3(sign * (g.r + 0.018), 0, key === 9 ? 0.063 : 0.071).applyQuaternion(rotation))
        const shoulder = wrist.parent!.parent!.getWorldPosition(new T.Vector3())
        const wanted = at.clone().sub(shoulder)
        const stretch = wanted.length() - 0.555
        if (stretch > 0 && (i === 0 || key === 8)) {
          const correction = wanted.normalize().multiplyScalar(-stretch)
          const radius = items[key]
            ? Math.hypot(items[key].w, items[key].d, items[key].h) / 2
            : key === 9
              ? 0.15
              : 0.091
          let room = 1
          for (const box of boxes) room = Math.min(room, ray(obj.position, correction, box, radius))
          correction.multiplyScalar(Math.max(0, room - 0.002))
          at.add(correction)
          obj.position.add(correction)
        }
        solve(wrist, at, pole)
        q.copy(rotation)
        curl =
          g.curl *
          (key >= 8 ? 1 : 0.28 + 0.72 * this.closure) *
          (p.action === 'Hide_object' ? 1 - 0.48 * path : 1)
      } else if (contact && i === (p.warden ? 1 : 0)) {
        const pointing = p.action === 'Switch_light'
        const at = contact
          .clone()
          .add(new T.Vector3(sign * (pointing ? 0 : 0.034), 0, pointing ? 0.158 : 0.079).applyQuaternion(yaw))
        solve(wrist, at, pole, reach)
        q.slerp(yaw, reach)
        curl = p.action === 'Push' ? 0.07 : 0.19 + reach * 0.74
      }
      if (key < 0 && !p.warden && !(contact && i === 0) && !p.caught) {
        // Present a low, asymmetric guard when unencumbered. Ease the free arm
        // back into its walk cycle while carrying or when looking at the feet.
        const both = type === -1 && !p.flash
        const weight =
          (both ? 1 : Math.max(0, stress - 0.4)) * (1 - T.MathUtils.smoothstep(-p.pitch, 0.72, 1.27))
        const speed = Math.hypot(p.vx, p.vz)
        if (!first && !i && both && !p.crouch && this.strap) {
          // Use the moving chest transform, including the player's height and turn.
          const strap = this.strap.getWorldPosition(new T.Vector3())
          const blend = 1 - T.MathUtils.smoothstep(speed, 0.5, 3.2)
          solve(wrist, strap.add(new T.Vector3(0.038, -0.105, -0.064).applyQuaternion(yaw)), pole, blend)
          q.slerp(
            yaw.clone().multiply(new T.Quaternion().setFromEuler(new T.Euler(1.48, 0.18, 0.45, 'YXZ'))),
            blend,
          )
          curl += 0.69 * blend
        }
        if (weight > 0 && this.guard > 0.01) {
          const stride = this.stride * Math.sin(phase - 0.28) * sign
          const breath = motion ? 0.004 * Math.sin(t * 2.31 + i * 0.91) : 0
          const lift = (0.016 + 0.047 * this.run) * stride
          const raise = weight * this.guard
          const guard = new T.Vector3(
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
          guard.add(this.lag).applyQuaternion(aim)
          let room = 1
          for (const b of boxes) room = Math.min(room, ray(origin, guard, b, 0.106))
          const at = guard.multiplyScalar(room).add(origin)
          solve(wrist, at, pole, raise)
          const rotation = aim
            .clone()
            .multiply(
              new T.Quaternion().setFromEuler(
                new T.Euler(
                  0.5 - 0.092 * i + 0.105 * stress + 0.065 * stride + 0.085 * this.run,
                  sign * (0.33 + 0.15 * i - 0.06 * stride),
                  sign * (0.65 + 0.54 * i - 0.23 * stress - 0.28 * this.run + 0.038 * stride),
                  'YXZ',
                ),
              ),
            )
          q.slerp(rotation, raise)
          curl += raise * (0.136 + 0.056 * i - 0.158 * stress + 0.42 * this.run + 0.026 * stride + breath * 4)
        }
      }
      if (key < 0 && !i) curl *= 1 - this.release * 0.94
      hand.mesh.position.copy(wrist.getWorldPosition(new T.Vector3()))
      hand.mesh.quaternion.copy(q)
      const elbow = wrist
        .parent!.getWorldPosition(new T.Vector3())
        .sub(hand.mesh.position)
        .applyQuaternion(q.clone().invert())
      elbow.x *= sign
      hand.forearm.quaternion.setFromUnitVectors(new T.Vector3(0, 0, 1), elbow.normalize())
      orient(wrist, q.clone().multiply(this.rest[i].clone().invert()))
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

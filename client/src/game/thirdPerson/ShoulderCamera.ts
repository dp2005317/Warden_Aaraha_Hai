import * as T from 'three'
import type { Player } from '../../../../shared/game'
import { ray, type Box } from '../../../../shared/scene'

export class ShoulderCamera {
  distance = 0
  side = 0.36
  private focus = 5
  private clear = false
  private eye = new T.Vector3()
  private aim = new T.Vector3()
  private offset = new T.Vector3()

  update(
    camera: T.PerspectiveCamera,
    boxes: Box[],
    enabled: boolean,
    side: number,
    dt: number,
    players: Player[] = [],
    local?: Player,
  ) {
    if (!enabled && !this.distance) {
      this.side = side * 0.36
      return false
    }
    const damp = T.MathUtils.damp
    this.side = damp(this.side, side * 0.36, 11, dt)
    const eye = this.eye.copy(camera.position)
    const aim = this.aim.set(0, 0, -1).applyQuaternion(camera.quaternion)
    // Lift across the centre of the pack during a shoulder swap.
    const cross = 1 - Math.abs(this.side) / 0.36
    const offset = this.offset.set(this.side, 0.105 + 0.095 * cross, 1.13).applyQuaternion(camera.quaternion)
    const full = offset.length()
    offset.normalize()
    let room = full,
      focus = 5
    for (const box of boxes) {
      room = Math.min(room, Math.max(0, ray(eye, offset, box, 0.14) - 0.015))
      focus = Math.min(focus, ray(eye, aim, box))
    }
    // Sweep a camera boom against other visible bodies, including teammates.
    // Limit each cylinder vertically so a crouched player can pass underneath.
    for (const other of players) {
      if (
        !local ||
        other === local ||
        (local.id && other.id === local.id) ||
        !other.online ||
        other.escaped ||
        other.caught
      )
        continue
      const dx = other.x - eye.x,
        dz = other.z - eye.z
      const along = dx * offset.x + dz * offset.z,
        lengthSq = offset.x ** 2 + offset.z ** 2
      if (along <= 0 || lengthSq < 1e-6) continue
      const disc = along * along - lengthSq * (dx * dx + dz * dz - 0.43 ** 2)
      if (disc < 0) continue
      const near = Math.max(0, (along - Math.sqrt(disc)) / lengthSq)
      const far = Math.min(room, (along + Math.sqrt(disc)) / lengthSq)
      if (near > far) continue
      const base = (other.y ?? 0) - 0.08
      const crown = base + (other.crouch ? 1.4 : 2.03)
      if (Math.abs(offset.y) < 1e-6) {
        if (eye.y >= base && eye.y <= crown) room = near
      } else {
        const bottom = (base - eye.y) / offset.y,
          top = (crown - eye.y) / offset.y
        const enter = Math.max(near, Math.min(bottom, top))
        if (enter <= Math.min(far, Math.max(bottom, top))) room = enter
      }
    }
    // Pull in immediately if a door closes. Require a little extra clearance
    // before extending again to avoid chatter at the edge of a doorway.
    this.clear = enabled && room > (this.clear ? 0.55 : 0.62) && offset.y > (this.clear ? -0.84 : -0.79)
    const target = this.clear ? room : 0
    this.distance = Math.min(room, damp(this.distance, target, target > this.distance ? 9 : 14, dt))
    if (this.distance < 0.002) {
      this.distance = 0
      this.focus = focus
      return false
    }
    const travel = T.MathUtils.smoothstep(this.distance, 0, full)
    const distance = Math.min(this.distance, full * travel)
    const zoom = T.MathUtils.lerp(1, 0.78, travel)
    camera.fov = T.MathUtils.radToDeg(2 * Math.atan(Math.tan(T.MathUtils.degToRad(camera.fov / 2)) * zoom))
    camera.updateProjectionMatrix()
    camera.position.addScaledVector(offset, distance)
    this.focus = damp(this.focus, focus, 26, dt)
    camera.lookAt(eye.addScaledVector(aim, Math.max(0.16, this.focus)))
    camera.updateMatrixWorld()
    // The camera can travel continuously while the near-plane crop still
    // excludes the local scalp, collar and backpack.
    return distance >= 0.49
  }
}

import { MathUtils } from 'three'
import type { Player } from '../../../../shared/game'

// The server owns movement. Advance the local animation phase by predicted
// travel so a 30 Hz packet cadence doesn't quantize steps, hands or camera.
export class Locomotion {
  private x = NaN
  private z = NaN
  private gait = 0
  private crouch = 0
  private speed = 0
  private strafe = 0
  private run = 0
  bob = 0
  roll = 0
  height = 1.62
  fovKick = 0
  update(p: Player, dt: number, time: number, motion: boolean) {
    const distance = Math.hypot(p.x - this.x, p.z - this.z)
    this.x = p.x
    this.z = p.z
    const reset = !Number.isFinite(distance) || distance > 0.38
    const speed = reset ? 0 : Math.min(4.05, distance / Math.max(0.001, dt))
    const smooth = (a: number, b: number, rate: number) => (reset ? b : MathUtils.damp(a, b, rate, dt))
    this.speed = smooth(this.speed, speed, 13)
    this.crouch = smooth(this.crouch, Number(p.crouch), 15)
    this.run = smooth(this.run, MathUtils.smoothstep(this.speed, 2.45, 3.95), 10)
    const stride = MathUtils.lerp(0.77 + 0.17 * this.run, 0.47, this.crouch)
    this.gait = reset ? (p.gait ?? 0) : (this.gait + Math.min(distance, 4.05 * dt) / (2 * stride)) % 1
    const lateral = Math.cos(p.yaw) * p.vx - Math.sin(p.yaw) * p.vz
    this.strafe = smooth(this.strafe, MathUtils.clamp(lateral / 3, -1, 1), 10)
    const phase = this.gait * Math.PI * 2
    const amount = MathUtils.smoothstep(this.speed, 0.06, 1.8) * (1 - 0.48 * this.crouch)
    this.bob = motion
      ? 0.0023 * Math.sin(time * 2.3) + (0.0095 + 0.009 * this.run) * Math.sin(2 * phase) * amount
      : 0
    this.roll = motion ? 0.0045 * Math.sin(phase) * amount - 0.009 * this.strafe : 0
    this.height = p.y + 1.62 - this.crouch * 0.6 + this.bob
    this.fovKick = motion ? 3.05 * this.run : 0
    return { ...p, gait: this.gait }
  }
}

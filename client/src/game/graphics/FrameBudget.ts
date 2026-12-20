// Ignore loading, tab changes and isolated shader compiles. Count a slow frame
// at most twice the intended frame time so a single spike cannot lower quality.
export class FrameBudget {
  scale = 1
  economy = false
  private time = 0
  private samples = 0
  private fast = 0
  private slow = 0
  private warmup = 0.65
  update(dt: number) {
    if (dt <= 0 || dt > 0.25) return false
    if (this.warmup > 0) {
      this.warmup -= dt
      return false
    }
    this.samples++
    this.time += Math.min(dt, 1 / 24)
    if (this.time < 1 || this.samples < 15) return false
    const fps = this.samples / this.time
    this.samples = this.time = 0
    this.fast = fps >= 58 ? this.fast + 1 : 0
    this.slow = fps < 54 ? this.slow + 1 : 0
    const prev = this.scale
    const economy = this.economy
    if (fps < 35 && this.slow >= 2) this.economy = true
    if (this.fast >= 3 && prev === 1) this.economy = false
    const delta = fps < 33 ? -0.17 : fps < 44 ? -0.1 : this.slow >= 2 ? -0.06 : this.fast >= 3 ? 0.055 : 0
    this.scale = Math.min(1, Math.max(0.59, prev + delta))
    if (this.scale === prev && this.economy === economy) return false
    this.fast = 0
    return true
  }
}
export function renderRatio(percent: number, scale: number, width: number, height: number, phone: boolean) {
  // Keep tablet and foldable fill rate bounded, independent of panel pixel density.
  const cap = phone ? Math.sqrt(1050000 / Math.max(width * height, 1)) : Infinity
  return Math.max(0.5, Math.min(percent / 100, cap) * scale)
}

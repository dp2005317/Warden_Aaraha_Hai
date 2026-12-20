import { MathUtils, type Quaternion } from 'three'
import { local, type Box } from '../../../../shared/scene'
import type { Point } from '../../../../shared/game'

// Match the base of a tumbling prop to the surface beneath it. Old height
// bands could leave a floating shadow at desk height anywhere in the room.
export function contactHeight(
  p: Point,
  rot: Quaternion,
  size: { w: number; h: number; d: number },
  boxes: Box[],
) {
  const { x, y, z, w } = rot
  const half =
    (Math.abs(2 * (x * y + w * z)) * size.w +
      Math.abs(1 - 2 * (x * x + z * z)) * size.h +
      Math.abs(2 * (y * z - w * x)) * size.d) *
    0.5
  let top = 0
  for (const b of boxes) {
    const h = b.y + b.h / 2
    if (h <= top || h > p.y + 0.015) continue
    const q = local(p, b)
    if (Math.abs(q.x) <= b.w * 0.5 && Math.abs(q.z) <= b.d * 0.5) top = h
  }
  return { height: top + 0.004, weight: 1 - MathUtils.smoothstep(p.y - half - top, 0.015, 0.28) }
}

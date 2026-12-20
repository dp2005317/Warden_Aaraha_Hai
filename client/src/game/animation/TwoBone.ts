import * as T from 'three'
const pos = (o: T.Object3D) => o.getWorldPosition(new T.Vector3())
export function orient(node: T.Object3D, q: T.Quaternion) {
  node.quaternion.copy(node.parent!.getWorldQuaternion(new T.Quaternion()).invert().multiply(q))
  node.updateWorldMatrix(false, false)
}
function aim(a: T.Object3D, b: T.Object3D, at: T.Vector3) {
  const origin = pos(a)
  const delta = new T.Quaternion().setFromUnitVectors(
    pos(b).sub(origin).normalize(),
    at.clone().sub(origin).normalize(),
  )
  orient(a, delta.multiply(a.getWorldQuaternion(new T.Quaternion())))
}

// Solve in metres in world space. Clamp the triangle before solving for the elbow/knee.
export function solve(end: T.Object3D, goal: T.Vector3, pole: T.Vector3, weight = 1) {
  const mid = end.parent!,
    start = mid.parent!
  const a = pos(start),
    b = pos(mid),
    c = pos(end)
  const axis = c.clone().lerp(goal, weight).sub(a)
  const l = a.distanceTo(b),
    r = b.distanceTo(c)
  const d = T.MathUtils.clamp(axis.length(), Math.abs(l - r) + 0.001, l + r - 0.0005)
  if (axis.lengthSq() < 1e-8) return
  axis.normalize()
  const h = (l * l + d * d - r * r) / (2 * d)
  const bend = pole.clone().addScaledVector(axis, -axis.dot(pole))
  if (bend.lengthSq() < 1e-6) return
  const joint = a
    .clone()
    .addScaledVector(axis, h)
    .addScaledVector(bend.normalize(), Math.sqrt(Math.max(0, l * l - h * h)))
  aim(start, mid, joint)
  aim(mid, end, a.addScaledVector(axis, d))
}

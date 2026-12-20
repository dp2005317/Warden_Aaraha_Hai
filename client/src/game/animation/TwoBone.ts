import * as T from 'three'

// Reusable scratch math avoids ~40+ allocations per character per frame during IK.
const _a = new T.Vector3()
const _b = new T.Vector3()
const _c = new T.Vector3()
const _axis = new T.Vector3()
const _bend = new T.Vector3()
const _joint = new T.Vector3()
const _origin = new T.Vector3()
const _dirA = new T.Vector3()
const _dirB = new T.Vector3()
const _qParent = new T.Quaternion()
const _qDelta = new T.Quaternion()
const _qCur = new T.Quaternion()

export function orient(node: T.Object3D, q: T.Quaternion) {
  node.parent!.getWorldQuaternion(_qParent).invert().multiply(q)
  node.quaternion.copy(_qParent)
  node.updateWorldMatrix(false, false)
}
function aim(a: T.Object3D, b: T.Object3D, at: T.Vector3) {
  a.getWorldPosition(_origin)
  b.getWorldPosition(_dirA).sub(_origin).normalize()
  _dirB.copy(at).sub(_origin).normalize()
  _qDelta.setFromUnitVectors(_dirA, _dirB)
  a.getWorldQuaternion(_qCur)
  orient(a, _qDelta.multiply(_qCur))
}

// Solve in metres in world space. Clamp the triangle before solving for the elbow/knee.
export function solve(end: T.Object3D, goal: T.Vector3, pole: T.Vector3, weight = 1) {
  const mid = end.parent!,
    start = mid.parent!
  start.getWorldPosition(_a)
  mid.getWorldPosition(_b)
  end.getWorldPosition(_c)
  _axis.copy(_c).lerp(goal, weight).sub(_a)
  const l = _a.distanceTo(_b),
    r = _b.distanceTo(_c)
  const d = T.MathUtils.clamp(_axis.length(), Math.abs(l - r) + 0.001, l + r - 0.0005)
  if (_axis.lengthSq() < 1e-8) return
  _axis.normalize()
  const h = (l * l + d * d - r * r) / (2 * d)
  _bend.copy(pole).addScaledVector(_axis, -_axis.dot(pole))
  if (_bend.lengthSq() < 1e-6) return
  _joint
    .copy(_a)
    .addScaledVector(_axis, h)
    .addScaledVector(_bend.normalize(), Math.sqrt(Math.max(0, l * l - h * h)))
  aim(start, mid, _joint)
  aim(mid, end, _a.addScaledVector(_axis, d))
}

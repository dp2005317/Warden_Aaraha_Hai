import { MeshoptSimplifier } from 'meshoptimizer'
import { BufferGeometry, Mesh, type Object3D } from 'three'

// A second index buffer uses the same sculpt, UVs, normals and skin weights.
// At 2.3 m, 0.7 mm spans less than one pixel even at 3840px and a 90° lens.
const reduced = new WeakMap<BufferGeometry, BufferGeometry>()
export async function prepareDetail(roots: Object3D[]) {
  if (!MeshoptSimplifier.supported) return
  await MeshoptSimplifier.ready
  for (const root of roots)
    root.traverse((o) => {
      if (!(o instanceof Mesh) || !/^(Binding|Canvas|Palm|Hardware|DutyBoot|Campus)/.test(o.name)) return
      const full: BufferGeometry = o.geometry
      if (!full.index || reduced.has(full)) return
      const pos = full.getAttribute('position')
      const xyz = new Float32Array(pos.count * 3)
      for (let i = 0; i < pos.count; i++) {
        xyz[3 * i] = pos.getX(i)
        xyz[3 * i + 1] = pos.getY(i)
        xyz[3 * i + 2] = pos.getZ(i)
      }
      const [indices] = MeshoptSimplifier.simplify(
        Uint32Array.from(full.index.array),
        xyz,
        3,
        Math.floor(full.index.count / 15) * 3,
        o.name.startsWith('Palm') ? 0.00038 : /^(Hardware|DutyBoot|Campus)/.test(o.name) ? 0.0012 : 0.0007,
        ['ErrorAbsolute'],
      )
      const far = new BufferGeometry()
      for (const [name, attr] of Object.entries(full.attributes)) far.setAttribute(name, attr)
      far.setIndex(Array.from(indices))
      full.addEventListener('dispose', () => far.dispose())
      reduced.set(full, far)
    })
}

export function gearDetail(meshes: Mesh[], compact = false) {
  const parts = meshes.flatMap((mesh) => {
    const near = mesh.geometry,
      far = reduced.get(near)
    return far ? [{ mesh, near, far }] : []
  })
  let distant = false
  return (metres: number) => {
    const next = metres > (compact ? (distant ? 1.34 : 1.6) : distant ? 2.08 : 2.32)
    if (next === distant) return
    for (const p of parts) p.mesh.geometry = next ? p.far : p.near
    distant = next
  }
}

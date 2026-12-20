import * as T from 'three'
import { ray, local, type Box } from '../../../../shared/scene'
import type { Item } from '../../../../shared/game'

// A single networked impact. Shards are cosmetic, with the same trajectories
// on every client. No additional rigid bodies, packets or timers are needed.
export function brokenGlass() {
  const group = new T.Group()
  group.visible = false
  const shard = new T.Shape()
  shard.moveTo(-0.57, -0.31)
  shard.lineTo(-0.43, 0.49)
  shard.lineTo(0.53, -0.16)
  shard.lineTo(-0.04, -0.33)
  shard.closePath()
  const geo = new T.ExtrudeGeometry(shard, {
    depth: 0.041,
    bevelThickness: 0.025,
    bevelSize: 0.034,
    bevelSegments: 1,
  })
    .center()
    .rotateX(-Math.PI / 2)
  const glass = new T.MeshStandardMaterial({
    roughness: 0.112,
    metalness: 0.21,
    envMapIntensity: 2.4,
    emissive: 0x281205,
  })
  // A pale specular edge reads against the dark floor even between
  // highlights from the window. Keep faces amber and varied in thickness.
  glass.customProgramCacheKey = () => 'fracture'
  glass.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <opaque_fragment>',
      `
      float facet=1.-abs(dot(normal,normalize(vViewPosition)));
      outgoingLight+=vec3(1.,.79,.5)*pow(clamp(facet,0.,1.),3.)*.61;
      #include <opaque_fragment>`,
    )
  }
  const bits = new T.InstancedMesh(geo, glass, 52)
  bits.receiveShadow = true
  bits.frustumCulled = false
  bits.instanceMatrix.setUsage(T.DynamicDrawUsage)
  const spill = new T.Mesh(
    new T.CircleGeometry(1, 52),
    new T.MeshStandardMaterial({
      color: 0x693513,
      transparent: true,
      opacity: 0.56,
      depthWrite: false,
      roughness: 0.09,
      envMapIntensity: 2.1,
    }),
  )
  const edge = spill.geometry.attributes.position
  for (let i = 1; i < edge.count; i++) {
    const a = ((i - 1) * Math.PI) / 26
    const r = 1 + Math.sin(5 * a) * 0.13 + 0.08 * Math.cos(9 * a) + Math.sin(a * 17) * 0.05
    edge.setXY(i, edge.getX(i) * r, edge.getY(i) * r)
  }
  spill.rotation.x = -Math.PI / 2
  spill.receiveShadow = true
  group.add(bits, spill)
  const lip = new T.LatheGeometry(
    [
      [0.013, -0.025],
      [0.016, -0.025],
      [0.014, 0.011],
      [0.017, 0.012],
      [0.017, 0.018],
      [0.015, 0.021],
      [0.011, 0.021],
      [0.011, 0.013],
      [0.012, -0.025],
      [0.013, -0.025],
    ].map(([x, y]) => new T.Vector2(x, y)),
    18,
  )
  const rim = new T.Mesh(lip, glass.clone())
  rim.material.color.setHex(0x813506)
  rim.material.onBeforeCompile = glass.onBeforeCompile
  rim.material.customProgramCacheKey = glass.customProgramCacheKey
  rim.receiveShadow = true
  group.add(rim)
  const pose = new T.Object3D()
  const parts = Array.from({ length: bits.count }, (_, i) => {
    const angle = i * 2.39996
    bits.setColorAt(i, new T.Color([0x9c4a17, 0x632805, 0xc88137, 0x8b420f, 0xebb15b][i % 5]))
    return {
      dir: new T.Vector3(Math.cos(angle), 0, Math.sin(angle)),
      extent: 0,
      length: 0.013 + 0.072 * (1 - i / bits.count) ** 3,
      flight: 0.17 + ((i * 0.2137) % 0.28),
      spin: 3 + (i % 8),
    }
  })
  let last: number | undefined,
    settled = false,
    poolRadius = 0.24
  function update(item: Item, age: number, boxes: Box[]) {
    group.visible = true
    if (item.brokenAt !== last) {
      last = item.brokenAt
      settled = false
      group.position.set(item.x, item.y - 0.025, item.z)
      const support = boxes.find((b) => {
        if (Math.abs(b.y + b.h / 2 - group.position.y) > 0.01) return false
        const q = local(item, b)
        return Math.abs(q.x) <= b.w / 2 && Math.abs(q.z) <= b.d / 2
      })
      poolRadius = 0.24
      if (support) {
        const q = local(item, support)
        poolRadius = Math.max(
          0.025,
          Math.min(poolRadius, (support.w / 2 - Math.abs(q.x)) * 0.8, (support.d / 2 - Math.abs(q.z)) * 0.8),
        )
      }
      parts.forEach((p, i) => {
        let distance = 0.056 + 0.51 * ((i * 0.71) % 1) ** 2
        for (const box of boxes) distance = Math.min(distance, ray(item, p.dir, box) - 0.026)
        if (support) {
          const at = local(item, support)
          const dir = local({ x: support.x + p.dir.x, y: support.y, z: support.z + p.dir.z }, support)
          for (const [v, d, r] of [
            [at.x, dir.x, support.w / 2],
            [at.z, dir.z, support.d / 2],
          ])
            if (Math.abs(d) > 1e-5)
              distance = Math.min(distance, (r - v * Math.sign(d)) / Math.abs(d) - p.length / 2)
        }
        p.extent = Math.max(0, distance)
      })
    }
    if (settled) return
    const t = Math.max(0, age)
    const pool = T.MathUtils.smoothstep(t, 0, 0.64)
    spill.scale.set(poolRadius * pool, 0.69 * poolRadius * pool, 1)
    const slide = T.MathUtils.smoothstep(t, 0, 0.52)
    const hop = Math.max(0, 0.41 - t)
    rim.position.copy(parts[4].dir).multiplyScalar(Math.min(parts[4].extent, 0.139) * slide)
    rim.position.y = 0.017 + 4.905 * hop * t
    rim.rotation.set(Math.PI / 2 + (1 - slide) * 11, 0.19, 1.04 + slide * 3.15)
    parts.forEach((p, i) => {
      const travel = Math.min(1, t / (p.flight * 1.57))
      const first = t < p.flight
      const duration = first ? p.flight : p.flight * 0.35
      const elapsed = Math.min(duration, first ? t : t - p.flight)
      const height = 4.905 * elapsed * (duration - elapsed)
      pose.position.copy(p.dir).multiplyScalar(p.extent * travel * (2 - travel))
      pose.position.y = height + 0.002 + p.length * 0.07
      const tumble = (1 - travel) ** 2 * p.spin
      pose.rotation.set(tumble, i * 4.72 + tumble, tumble * 0.83 + Math.sin(5 * i) * 0.13)
      pose.scale.set(p.length, Math.min(0.048, p.length), p.length * (0.42 + (i % 4) * 0.13))
      pose.updateMatrix()
      bits.setMatrixAt(i, pose.matrix)
    })
    bits.instanceMatrix.needsUpdate = true
    settled = t > 0.76
  }
  return {
    group,
    update,
    dispose() {
      lip.dispose()
      rim.material.dispose()
      bits.dispose()
      glass.dispose()
      geo.dispose()
      spill.geometry.dispose()
      spill.material.dispose()
    },
  }
}

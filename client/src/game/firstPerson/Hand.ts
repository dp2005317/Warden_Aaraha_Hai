import * as T from 'three'

// Coordinates relative to the centre of each exported prop. Local +Z points back to the carrier.
export const grips = [
  { x: 0.14, y: 0.012, r: 0.016, roll: 0, curl: 1.02 }, // centre of the curved Bakelite handle
  { x: 0.04, y: 0, r: 0.041, roll: -Math.PI / 2, curl: 0.65 },
  { x: 0.145, y: 0, r: 0.025, roll: Math.PI / 2, curl: 0.55 },
  { x: 0, y: 0, r: 0.033, roll: 0, curl: 0.76 },
  { x: 0.011, y: -0.012, r: 0.019, roll: 0, curl: 0.81 },
  { x: 0.004, y: -0.022, r: 0.038, roll: 0, curl: 0.75 },
  { x: 0.006, y: -0.003, r: 0.016, roll: -Math.PI / 2, curl: 0.99 },
  { x: 0.01, y: 0, r: 0.009, roll: -Math.PI / 2, curl: 0.84 },
  { x: 0.024, y: -0.037, r: 0.015, roll: 0, curl: 0.64 }, // phone
  { x: 0, y: 0, r: 0.025, roll: 0, curl: 0.87 }, // torch
]

// Cross-sections along the hand, in mm. Vertices share a smooth skin across the flexion creases.
export function buildHand(skin: T.MeshStandardMaterial, detail: boolean, sculpt?: T.SkinnedMesh) {
  const wrist = new T.Bone(),
    bones = [wrist],
    fingers: T.Bone[][] = []
  const vertices: number[] = [],
    uv: number[] = [],
    indices: number[] = [],
    joints: number[] = [],
    weights: number[] = [],
    colors: number[] = []
  const sides = detail ? 48 : 12
  wrist.name = 'Wrist'
  type Row = [number, number, number, number, number, number?, number?, number?]
  function loft(rows: Row[], nail = false) {
    if (sculpt) return
    const start = vertices.length / 3
    rows.forEach(([x, y, z, rx, ry, b = 0, f = 0, shade = 1], i) => {
      for (let j = 0; j <= sides; j++) {
        const a = (j / sides) * Math.PI * 2
        const ridge = Math.sin(6.1 * a + z * 0.005)
        const extensor = Math.max(0, Math.cos(a)) ** 2 * Math.sin(Math.PI * T.MathUtils.clamp(-z / 90, 0, 1))
        const bulge =
          b === 0 && !nail ? 0.31 * Math.sin(a * 5 + z * 0.015) + extensor * (ridge ** 6 * 2.18 - 0.6) : 0
        const pad = b === 0 ? Math.exp(-(((a - 2.4) / 0.69) ** 2 + ((z + 36) / 24) ** 2)) : 0
        vertices.push(
          (x + (rx + bulge) * Math.cos(a) - pad * 6.8) * 0.001,
          (y + ry * Math.sin(a) + pad * 3.7) * 0.001,
          z * 0.001,
        )
        uv.push((j / sides) * 0.62, (z + 203) * 0.0048)
        joints.push(b, f ? b + 1 : b, 0, 0)
        weights.push(1 - f, f, 0, 0)
        const palm = nail ? 0 : Math.max(0, -Math.cos(a)) * 0.18
        const val = shade * (1 + palm + (b === 0 ? extensor * ridge ** 6 * 0.087 : 0))
        colors.push(val, val * (nail ? 1.35 : 0.94 + palm * 0.5), val * (nail ? 1.84 : 0.91 + palm * 0.8))
        if (i && j) {
          const k = start + i * (sides + 1) + j,
            l = k - sides - 1
          indices.push(l - 1, k - 1, k, l - 1, k, l)
        }
      }
    })
  }
  loft([
    [0, 0, 309, 20, 21],
    [0, 0, 291, 40, 42],
    [0, 0, 266, 47, 47],
    [-1, 2, 235, 49, 51],
    [-3, 4, 204, 50, 52],
    [-3, 4, 168, 46, 49],
    [-3, 4, 129, 40, 44],
    [-1, 3, 94, 34, 39],
    [0, 2, 61, 29, 34],
    [0, 1, 38, 26, 32],
    [0, 1, 28, 25, 31],
    [0, 1, 20, 25, 31],
    [0, 0, 12, 25, 31],
    [0, 0, 6, 24, 30, 0, 0, 0.9],
    [0, 0, 0, 24, 30],
    [-1, 1, -7, 24, 32],
    [-2, 2, -15, 24, 34],
    [-2, 2, -22, 24, 37],
    [-3, 4, -34, 22, 41],
    [-3, 4, -48, 21, 44],
    [-1, 2, -62, 18, 45],
    [0, 1, -76, 16, 44],
    [0, 1, -83, 16, 41],
    [0, 2, -91, 11, 36],
    [0, 2, -95, 1, 29],
  ])
  const lengths = [
    [35, 24, 18],
    [39, 26, 20],
    [36, 24, 18],
    [29, 18, 16],
    [26, 22, 17],
  ]
  lengths.forEach(([a, b, c], i) => {
    const thumb = i === 4,
      x = thumb ? -12 : 0,
      y = thumb ? 21 : 32 - i * 21,
      z = thumb ? -26 : [-84, -89, -85, -77][i],
      r = [10.3, 10.7, 10, 8.9, 13.5][i]
    const base = bones.length
    const chain = [new T.Bone(), new T.Bone(), new T.Bone()]
    fingers.push(chain)
    chain.forEach((bone, k) => {
      bone.name = ['Index', 'Middle', 'Ring', 'Little', 'Thumb'][i] + (k + 1)
      bone.position.copy(
        k ? new T.Vector3(0, 0, -(k === 1 ? a : b) * 0.001) : new T.Vector3(x * 0.001, y * 0.001, z * 0.001),
      )
      ;(k ? chain[k - 1] : wrist).add(bone)
      bones.push(bone)
    })
    if (sculpt) return
    const rows: Row[] = []
    for (const [d, rad, col] of [
      [-14, 0.4, 0.85],
      [-6, 1.11, 1],
      [0, 1.18, 0.95],
      [6, 1.09, 1],
      [a * 0.59, 0.96, 1],
      [a - 5, 1.01, 1],
      [a - 2, 1.035, 0.8],
      [a, 1.08, 0.99],
      [a + 2, 1.02, 0.77],
      [a + 6, 0.93, 1],
      [a + b - 6, 0.86, 1],
      [a + b - 2, 0.9, 0.92],
      [a + b, 0.91, 0.94],
      [a + b + 3, 0.85, 1],
      [a + b + c - 9, 0.83, 1],
      [a + b + c - 5, 0.76, 1],
      [a + b + c - 2, 0.57, 1],
      [a + b + c, 0.002, 1],
    ]) {
      const joint = d < a + 6 ? 0 : 1
      rows.push([
        x,
        y,
        z - d,
        r * rad,
        r * rad * 0.96,
        base + joint,
        T.MathUtils.clamp((d - (joint ? a + b : a) + 6) / 12, 0, 1),
        col,
      ])
    }
    const baseVertex = vertices.length / 3
    loft(rows)
    // Blend the webs and thenar pad back into the palm. With a rigid digit
    // base the edge of the tube protrudes as the proximal knuckle flexes.
    for (let row = 0; row < 4; row++)
      for (let k = 0; k <= sides; k++) {
        const v = 4 * (baseVertex + row * (sides + 1) + k)
        const w = [0.04, 0.31, 0.72, 0.97][row]
        joints[v] = 0
        joints[v + 1] = base
        weights[v] = 1 - w
        weights[v + 1] = w
      }
    const tip = z - a - b - c
    const firstNailVertex = vertices.length
    loft(
      [
        [x + r * 0.83, y, tip + 14, 0.5, 3, base + 2, 0, 1.3],
        [x + r * 0.81, y, tip + 12, 1.1, 5.5, base + 2, 0, 1.45],
        [x + r * 0.78, y, tip + 6, 1.1, 5.3, base + 2, 0, 1.45],
        [x + r * 0.69, y, tip + 3, 0.7, 3.8, base + 2, 0, 1.65],
      ],
      true,
    )
    // Thumbnail faces upward across the grasp rather than toward the index.
    if (thumb)
      for (let j = firstNailVertex; j < vertices.length; j += 3) {
        const dx = vertices[j] - x * 0.001,
          dy = vertices[j + 1] - y * 0.001
        vertices[j] = x * 0.001 - dy
        vertices[j + 1] = y * 0.001 + dx
      }
  })
  // One continuous surface runs from the cuff over the wrist. Bone 16 tracks
  // the elbow in hand space, so pronation cannot pinch off the old wrist.
  const forearm = new T.Bone()
  forearm.name = 'Forearm'
  wrist.add(forearm)
  bones.push(forearm)
  for (let j = 0; j < vertices.length / 3; j++) {
    if (joints[j * 4] !== 0 || joints[j * 4 + 1] !== 0) continue
    const z = vertices[j * 3 + 2]
    const f = T.MathUtils.smoothstep(z, -0.023, 0.033)
    joints[j * 4 + 1] = 16
    weights[j * 4] = 1 - f
    weights[j * 4 + 1] = f
    uv[j * 2 + 1] = (z + 0.2) * 1.89
  }
  const geo = sculpt?.geometry ?? new T.BufferGeometry()
  if (!sculpt) {
    for (const [name, data, size] of [
      ['position', vertices, 3],
      ['uv', uv, 2],
      ['color', colors, 3],
      ['skinWeight', weights, 4],
    ] as const)
      geo.setAttribute(name, new T.Float32BufferAttribute(data, size))
    geo.setAttribute('skinIndex', new T.Uint16BufferAttribute(joints, 4))
    geo.setIndex(indices)
    geo.computeVertexNormals()
  }
  const material = skin.clone()
  material.vertexColors = true
  material.roughness = 0.65
  material.envMapIntensity = 0.4
  material.normalScale.multiplyScalar(0.52)
  material.color.multiply(new T.Color(0.87, 1.18, 1.42))
  material.customProgramCacheKey = () => 'hand-skin'
  material.onBeforeCompile = (shader) => {
    shader.vertexShader =
      'varying vec3 bindHand;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\nbindHand=position*1000.;',
      )
    shader.fragmentShader =
      'varying vec3 bindHand;\n' +
      shader.fragmentShader
        .replace(
          '#include <color_fragment>',
          `#include <color_fragment>
        float nail=smoothstep(1.22,1.67,vColor.b/max(.001,vColor.r));
        vec3 p=bindHand;
        float dorsal=smoothstep(.0,12.,p.x);
        float tendon=sin(.21*p.y+.011*p.z);
        float capillary=exp(-pow(abs(p.y-6.*sin(p.z*.04)-.092*p.z)*.47,2.));
        float vein=capillary*dorsal*(1.-smoothstep(60.,144.,abs(p.z)));
        float knuckle=exp(-pow(abs(p.z+84.+.006*p.y*p.y)*.09,2.));
        float crease=sin(p.z*4.7+sin(p.y*.49))*(1.-smoothstep(.22,.72,fwidth(p.z)));
        vec3 skinTint=vec3(.87,1.02,1.05)+vein*vec3(-.18,.03,.02);
        skinTint*=1.+knuckle*(.042*crease-.084)+.033*dorsal*tendon;
        diffuseColor.rgb*=mix(skinTint,vec3(1.08,1.12,1.11),nail);
      `,
        )
        .replace(
          '#include <roughnessmap_fragment>',
          `#include <roughnessmap_fragment>
        roughnessFactor=mix(clamp(roughnessFactor,.47,.67),.39,nail);`,
        )
        .replace(
          '#include <opaque_fragment>',
          `
        vec3 rim = diffuseColor.rgb*vec3(.074,.059,.048);
        outgoingLight=outgoingLight/(1.+.39*outgoingLight)+rim;
        #include <opaque_fragment>`,
        )
  }
  const mesh = new T.SkinnedMesh(geo, material)
  mesh.add(wrist)
  mesh.updateMatrixWorld()
  // Blender's glTF exporter orders joints by name. Keep the animation chains
  // independent for each wrist while sharing one immutable sculpt and skin.
  const ordered = sculpt?.skeleton.bones.map((b) => bones.find((j) => j.name === b.name)!) ?? bones
  mesh.bind(new T.Skeleton(ordered))
  mesh.castShadow = mesh.receiveShadow = true
  mesh.frustumCulled = false
  // The middle fingers close first. The opposing thumb settles last.
  const flex = [0.18, 0.18, 0.18, 0.18, 0.18]
  const response = [31, 39, 35, 27, 22]
  function pose(target: number, point = false, key = -1, dt = 0, time = 0) {
    fingers.forEach(([base, mid, tip], i) => {
      const slack = key === -1 && time ? 0.018 * Math.sin(time * (1.84 + i * 0.061) + i * 0.87) : 0
      const curl = (flex[i] = dt ? T.MathUtils.damp(flex[i], target + slack, response[i], dt) : target)
      if (i === 4) {
        base.rotation.set(0.32 - 0.19 * curl, 0.48 + 0.52 * curl, -0.14, 'YXZ')
        if (key === -1) {
          const close = T.MathUtils.smoothstep(curl, 0.32, 0.8)
          base.rotation.set(0.68 - 0.47 * close, 0.38 + 0.59 * curl, 0.11 - 0.25 * close, 'YXZ')
        }
        if (key === 8) base.rotation.set(0.31 + 0.017 * Math.sin(time * 2.31), 1.22, -0.24, 'YXZ')
        if (key === 5) base.rotation.set(0.26, 1.13, -0.22, 'YXZ')
        if (key === 2) base.rotation.set(0.25, 1.24, 0, 'YXZ')
        mid.rotation.y = -0.13 - 0.55 * curl
        tip.rotation.y = -0.14 - 0.51 * curl
        if (key === 8) {
          mid.rotation.y = -0.62
          tip.rotation.y = -0.22
        }
      } else {
        const c =
          point && i === 0
            ? 0.035
            : curl * (0.82 + i * 0.118) +
              (key === -1 ? [0, 0.035, 0.097, 0.164][i] * Math.max(0, 1 - curl * 2) : 0)
        base.rotation.set((1.35 - i) * 0.175 * (1 - c), 0.028 + c * 0.94, (i - 1.5) * 0.048)
        mid.rotation.y = 0.09 + c * 1.24
        tip.rotation.y = 0.04 + c * 0.84
        if (key === 5 || key === 3) {
          // Four contact points along the curved wall of the bottle or can.
          base.rotation.y = curl * (1.04 + 0.046 * i)
          mid.rotation.y = curl * (1.21 + 0.052 * i)
          tip.rotation.y = curl * (0.79 + 0.037 * i)
        }
        if (key === 2) {
          base.rotation.y = 0.52
          mid.rotation.y = 0.42
          tip.rotation.y = 0.15
        }
        if (key === 8) {
          base.rotation.y = 1.21
          mid.rotation.y = 0.64
          tip.rotation.y = 0.22
        }
      }
    })
  }
  return {
    mesh,
    pose,
    forearm,
    dispose() {
      mesh.skeleton.dispose()
      if (!sculpt) geo.dispose()
      material.dispose()
    },
  }
}

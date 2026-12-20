import * as T from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { extension, wing, exitPoint, wingIndex } from '../../../shared/scene'

// The original four leaves were decorative. Remove the unbroken wall behind them
// while preserving the end grilles, pipe runs and every original door assembly.
export function buildWing(env: T.Group, group: T.Group) {
  const owned = new Set<{ dispose(): void }>()
  const keep = <A extends { dispose(): void }>(v: A) => {
    owned.add(v)
    return v
  }
  const materials = new Map<string, T.MeshStandardMaterial>()
  env.traverse((o) => {
    if (o instanceof T.Mesh) materials.set(o.material.name, o.material)
  })
  env.getObjectByName('Block_C')!.traverse((o) => {
    if (!(o instanceof T.Mesh) || !['moss', 'lime', 'slab'].includes(o.material.name)) return
    const geo = o.geometry.clone(),
      attr = geo.getAttribute('position'),
      idx = geo.index
    const indices: number[] = []
    for (let j = 0; j < (idx?.count ?? attr.count); j += 3) {
      const ids = [0, 1, 2].map((k) => (idx ? idx.getX(j + k) : j + k))
      if (ids.every((k) => attr.getY(k) < -2.91 && Math.abs(attr.getX(k)) < 7.43)) continue
      indices.push(...ids)
    }
    geo.setIndex(indices)
    o.geometry = keep(geo)
  })
  const batches = new Map<T.Material, T.BufferGeometry[]>()
  function box(
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    material: string | T.Material,
  ) {
    const geo = new T.BoxGeometry(w, h, d)
    const uv = geo.getAttribute('uv'),
      normal = geo.getAttribute('normal')
    for (let i = 0; i < uv.count; i++)
      uv.setXY(
        i,
        (uv.getX(i) * (Math.abs(normal.getX(i)) > 0.5 ? d : w)) / 2,
        (uv.getY(i) * (Math.abs(normal.getY(i)) > 0.5 ? d : h)) / 2,
      )
    const mat = typeof material === 'string' ? materials.get(material)! : material
    if (!batches.has(mat)) batches.set(mat, [])
    batches.get(mat)!.push(geo.translate(x, y, z))
  }
  function sign(
    text: string,
    w: number,
    h: number,
    x: number,
    y: number,
    z: number,
    angle: number,
    color = '#4c1813',
  ) {
    const canvas = document.createElement('canvas')
    canvas.width = 512
    canvas.height = 116
    const ctx = canvas.getContext('2d')!
    ctx.fillStyle = color
    ctx.fillRect(0, 0, 512, 116)
    ctx.fillStyle = ctx.strokeStyle = '#ffeaca'
    ctx.lineWidth = 3
    ctx.strokeRect(5, 5, 502, 106)
    ctx.font = 'bold 65px monospace'
    ctx.textAlign = 'center'
    ctx.fillText(text, 256, 80, 475)
    const texture = keep(new T.CanvasTexture(canvas))
    texture.colorSpace = T.SRGBColorSpace
    const label = new T.Mesh(keep(new T.PlaneGeometry(w, h)), keep(new T.MeshBasicMaterial({ map: texture })))
    label.rotation.y = angle
    label.position.set(x, y, z)
    group.add(label)
    return label
  }
  for (const b of extension) {
    if (b.name === 'Wall' && b.h > 2) {
      box(b.x, 0.68, b.z, b.w, 1.36, b.d, 'moss')
      box(b.x, 2.38, b.z, b.w, 2.04, b.d, 'lime')
      box(b.x, 0.05, b.z, b.w + 0.01, 0.1, b.d + 0.01, 'slab')
    } else box(b.x, b.y, b.z, b.w, b.h, b.d, b.name.startsWith('floor') ? 'stone' : 'slab')
  }
  let roomNodes: T.Object3D[] = []
  const interiors: T.Object3D[][] = []
  function prop(name: string, x: number, z: number, y = 0, angle = 0) {
    const node = env.getObjectByName(name)!.clone()
    node.position.set(x, -z, y)
    node.rotation.set(0, 0, angle)
    env.getObjectByName('World')!.add(node)
    roomNodes.push(node)
    return node
  }
  function poster(i: number, x: number) {
    const canvas = document.createElement('canvas')
    canvas.width = 320
    canvas.height = 460
    const ctx = canvas.getContext('2d')!
    const paper = '#f0d5a5'
    ctx.fillStyle = inks[i]
    ctx.fillRect(0, 0, 320, 460)
    ctx.strokeStyle = ctx.fillStyle = paper
    ctx.lineWidth = 4
    ctx.strokeRect(10, 10, 300, 440)
    ctx.textAlign = 'center'
    ctx.font = 'bold 36px monospace'
    ctx.fillText(posters[i], 160, 378, 270)
    ctx.font = 'bold 16px monospace'
    ctx.fillText('BLOCK C   /   FRIDAY  6 PM', 160, 420, 260)
    const circle = (x: number, y: number, r: number) => {
      ctx.beginPath()
      ctx.arc(x, y, r, 0, Math.PI * 2)
      ctx.stroke()
    }
    ctx.save()
    ctx.translate(160, 180)
    ctx.lineWidth = 9
    if (i === 0) {
      ctx.rotate(0.61)
      ctx.fillRect(-35, -54, 62, 168)
      ctx.fillRect(-15, -127, 22, 94)
      circle(74, -56, 28)
    } else if (i === 1) {
      for (let r = 18; r < 124; r += 14) circle(0, 0, r)
      ctx.fillRect(79, -105, 13, 115)
      ctx.fillRect(62, -4, 30, 20)
    } else if (i === 2) {
      ctx.strokeRect(-102, -70, 204, 153)
      ctx.fillRect(-5, -110, 10, 40)
      circle(0, -120, 10)
      for (const x of [-47, 47]) circle(x, -12, 18)
      ctx.fillRect(-49, 38, 98, 10)
    } else {
      ctx.rotate(-0.28)
      ctx.strokeRect(-91, -118, 182, 236)
      for (let y = -108; y < 110; y += 30) for (const x of [-79, 63]) ctx.fillRect(x, y, 16, 17)
      ctx.beginPath()
      ctx.moveTo(-30, -47)
      ctx.lineTo(47, 0)
      ctx.lineTo(-30, 47)
      ctx.fill()
    }
    ctx.restore()
    const map = keep(new T.CanvasTexture(canvas))
    map.colorSpace = T.SRGBColorSpace
    const print = new T.Mesh(
      keep(new T.PlaneGeometry(0.52, 0.75)),
      keep(new T.MeshStandardMaterial({ map, roughness: 1 })),
    )
    print.position.set(x, 2.03, 9.505)
    print.rotation.set(0, Math.PI, ((i % 2) - 0.5) * 0.09)
    group.add(print)
    return print
  }
  const fans: T.Object3D[] = []
  const posters = ['CRICKET XI', 'MUSIC CLUB', 'ROBOTICS', 'FILM SOCIETY']
  const inks = ['#154039', '#65321f', '#1d3c57', '#542039']
  for (const r of wing) {
    roomNodes = []
    interiors.push(roomNodes)
    prop('Cot_West', r.bed, 5.85)
    prop('Study_table', r.x, 8.78)
    prop('Waste_bin', r.bin, 7.57)
    prop('Chair_1', r.x - 0.46 * r.side, 7.75, 0, 0.29 * r.side + Math.PI)
    const i = interiors.length - 1
    prop('Notices', r.x, 9.45, 1.97, Math.PI)
    roomNodes.push(poster(i, r.x + r.side * (i === 0 || i === 3 ? 1.34 : 1.06)))
    // Vary the fabrics without changing the cot's collision or hiding volume.
    roomNodes[0].traverse((o) => {
      if (!(o instanceof T.Mesh) || !['wool', 'linen', 'check'].includes(o.material.name)) return
      o.material = keep(o.material.clone())
      o.material.color.multiply(new T.Color([0x91c9be, 0xedb188, 0xa7b4ed, 0xda98ac][i]))
    })
    fans.push(prop('Crompton_fan', r.x, 6.35, 3.17).getObjectByName('Fan_rotor')!)
    const light = new T.PointLight(r.side > 0 ? 0xffb673 : 0xb8d9ff, 7, 5.8)
    light.position.set(r.x, 2.64, 6.28)
    group.add(light)

    roomNodes.push(sign('ROOM ' + r.number, 1.03, 0.235, r.x, 2.68, 9.41, Math.PI))
    sign(String(r.number), 0.58, 0.14, r.x, 3.06, 2.937, Math.PI)
    roomNodes.push(sign('HALL', 0.68, 0.16, r.x, 2.92, 3.16, 0))
  }
  for (const side of [-1, 1]) box(7.313, 1.22, exitPoint.z + side * 0.84, 0.105, 2.44, 0.19, 'iron')
  box(7.313, 2.67, exitPoint.z, 0.105, 0.46, 1.87, 'iron')
  // Keep the sliding leaves out of the static batches. The backlit screen
  // masks the level boundary as the player crosses the exit sensor.
  const panels = [-1, 1].map((side) => {
    const panel = new T.Group()
    const leaf = new T.Mesh(keep(new T.BoxGeometry(0.1, 2.44, 0.75)), materials.get('redwood'))
    leaf.castShadow = leaf.receiveShadow = true
    const rail = new T.Mesh(keep(new T.BoxGeometry(0.065, 0.09, 0.645)), materials.get('brass'))
    rail.position.set(-0.075, -0.11, 0)
    panel.add(leaf, rail)
    group.add(panel)
    panel.position.set(7.31, 1.22, exitPoint.z + side * 0.375)
    return { panel, side }
  })
  const rainTime = { value: 0 }
  const outside = new T.Mesh(
    keep(new T.PlaneGeometry(1.5, 2.44)),
    keep(
      new T.ShaderMaterial({
        uniforms: { rainTime },
        vertexShader: `
      varying vec2 st;
      void main(){st=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}
    `,
        fragmentShader: `
      varying vec2 st;
      uniform float rainTime;
      void main() {
        // A rain-softened silhouette of the facing dormitory, with warm
        // windows and a cyan sky. Keep the highlights below bloom threshold.
        float dusk = smoothstep(.06,1.,st.y);
        vec3 sky = mix(vec3(.025,.055,.076),vec3(.11,.28,.42),dusk);
        float rim = exp(-8.*distance(st,vec2(.71,.72)));
        float roof = .48 + .105*step(st.x,.44) + .046*step(.78,st.x);
        vec2 tile = st * vec2(9.,11.);
        vec2 grid = floor(tile);
        vec2 edge = abs(fract(tile)-.5);
        float pane = (1.-smoothstep(.17,.23,edge.x))*(1.-smoothstep(.20,.28,edge.y));
        float on = step(.72,fract(sin(dot(grid,vec2(91.2,47.43)))*41243.1));
        vec3 block = vec3(.014,.032,.055) + pane * mix(vec3(.016,.033,.054),vec3(.43,.225,.094),on);
        sky = mix(block,sky,smoothstep(roof-.007,roof+.007,st.y));
        float post = abs(fract(st.x*4.+.5)-.5);
        float fence = (1.-smoothstep(.014,.026,post))*(1.-smoothstep(.29,.31,st.y));
        float rail = 1.-smoothstep(.006,.013,abs(st.y-.30));
        vec2 rain = vec2((st.x-.18*st.y)*123.,st.y*9.);
        float seed = fract(971.23*sin(floor(rain.x)*41.7));
        float streak = pow(fract(rain.y+rainTime*(5.+seed*3.)+seed),7.)*seed;
        sky = (sky + vec3(.39,.48,.54)*rim)*(1.-.73*max(fence,rail));
        gl_FragColor=vec4(sky + vec3(.048,.069,.089)*streak,1.);
      }
    `,
      }),
    ),
  )
  outside.position.set(7.326, 1.22, exitPoint.z)
  outside.rotation.y = -Math.PI / 2
  group.add(outside)
  for (const [material, parts] of batches) {
    const mesh = new T.Mesh(keep(mergeGeometries(parts)), material)
    mesh.castShadow = mesh.receiveShadow = true
    group.add(mesh)
    for (const part of parts) part.dispose()
  }
  batches.clear()
  const lamp = new T.PointLight(0xff452d, 3, 3.4)
  lamp.position.set(6.77, 2.53, 1.55)
  group.add(lamp)
  sign('EXIT', 1.24, 0.36, 7.215, 2.66, exitPoint.z, -Math.PI / 2, '#0d4738')
  sign('EXIT  →', 1.09, 0.26, 5.93, 1.91, 0.216, 0, '#0d4738')
  sign('←  EXIT', 0.99, 0.235, 6.1, 1.91, 2.93, Math.PI, '#0d4738')
  const statuses = ['KEY REQUIRED', 'RUN TO EXIT'].map((word, i) =>
    sign(word, 1.21, 0.32, 7.215, 1.8, exitPoint.z, -Math.PI / 2, i ? '#11563c' : '#571713'),
  )
  const visibleRooms = wing.map(() => false)
  return {
    interiors,
    visible(x: number, z: number) {
      return z < 3.16 || visibleRooms[wingIndex(x)]
    },
    frame(t: number, key: boolean, unlocked: boolean, doors: number[], x: number, z: number, open: number) {
      interiors.forEach((nodes, i) => {
        const visible = (z > 2.85 && wingIndex(x) === i) || Math.abs(doors[5 + i]) > 0.001
        visibleRooms[i] = visible
        for (const node of nodes) node.visible = visible
      })
      for (const f of fans) f.rotation.z = t * 2.1
      rainTime.value = t
      outside.visible = unlocked
      for (const { panel, side } of panels) {
        panel.visible = open < 1
        panel.scale.z = 1 - open
        panel.position.z = exitPoint.z + side * 0.375 * (1 + open)
      }
      statuses.forEach((o, i) => (o.visible = !unlocked && i === (key ? 1 : 0)))
      lamp.color.setHex(unlocked ? 0x92e6ff : key ? 0xffae48 : 0xff452d)
      lamp.intensity = 3 + open * 6
      lamp.distance = 3.4 + open * 2.8
    },
    dispose() {
      for (const o of owned) o.dispose()
    },
  }
}

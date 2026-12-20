import * as T from 'three'

// Subdivide the source's 80 cm corridor slabs into 40 cm inlaid tiles.
// Use world coordinates to preserve the pattern across UV seams and LODs.
const floorDetail = `
  float hall = smoothstep(.15,.22,metres.z)*(1.-smoothstep(2.92,2.99,metres.z));
  vec2 tile = (metres.xz-vec2(0.,1.575))/.40;
  vec2 edge = .5-abs(fract(tile)-.5);
  float fw = min(.17,max(.001,length(fwidth(tile))*.55));
  float joint = 1.-smoothstep(.003,.009+fw,min(edge.x,edge.y));
  float inset = 1.-smoothstep(.147-fw,.154+fw,edge.x+edge.y);
  float border = smoothstep(2.46,2.48,abs(tile.y))*(1.-smoothstep(2.58,2.60,abs(tile.y)));
  float fleck = fract(dot(floor(tile),vec2(.731,.357)));
  float edgeShade = smoothstep(0.,.48,min(metres.z-.19,2.96-metres.z));
  // Keep the terrazzo aggregate from sparkling as the camera moves.
  #ifdef USE_MAP
    vec3 fineStone = diffuseColor.rgb;
    diffuseColor.rgb = mix(fineStone, diffuse * texture2D(map,vMapUv,1.65).rgb,.78);
    diffuseColor.rgb = mix(diffuseColor.rgb,vec3(.139,.143,.14),.22*(1.-hall));
  #endif
  float chip = sqrt(max(.001,dot(diffuseColor.rgb,vec3(.26,.67,.07))));
  vec3 stone = mix(diffuseColor.rgb,vec3(chip)*vec3(.79,.84,.77),.51);
  stone *= (.87+.2*fleck)*(.6+.4*edgeShade);
  diffuseColor.rgb = mix(diffuseColor.rgb,stone*mix(vec3(1.),vec3(.112,.153,.162),max(border,inset))*(1.-.61*joint),hall);
`
const wallDetail = `
  float height = metres.y;
  float base = smoothstep(.08,.53,height)*(1.-.48*smoothstep(2.91,3.39,height));
  float dirt = 1.-smoothstep(-.01,.22,height-1.36);
  float wear = smoothstep(1.35,1.38,height);
  float film = dot(diffuseColor.rgb,vec3(.31,.60,.09));
  diffuseColor.rgb = mix(diffuseColor.rgb,vec3(film),.48)*mix(vec3(.51,.81,.89),vec3(.61,.77,.78),wear);
  diffuseColor.rgb *= (.51+.49*base)*(1.-.28*dirt*wear);
`
export function finishSurfaces(root: T.Object3D) {
  const changed = new Map<T.MeshStandardMaterial, T.MeshStandardMaterial>()
  const sill: T.BufferGeometry[] = []
  root.getObjectByName('Room_207')?.traverse((o) => {
    if (!(o instanceof T.Mesh) || o.material.name !== 'slab') return
    const geometry = o.geometry.clone()
    const { position, normal, uv } = geometry.attributes
    // Remap just the bevelled sill in the source's Z-up coordinates.
    // Lower the cap slightly to clear the bottom rail of the grille.
    for (let i = 0; i < position.count; i++) {
      const x = position.getX(i),
        y = position.getY(i),
        z = position.getZ(i)
      if (Math.abs(x) > 1.9 || y < 7 || z < 0.88 || z > 0.97) continue
      position.setZ(i, z - 0.012)
      uv.setXY(
        i,
        Math.abs(normal.getX(i)) > 0.7 ? y * 0.4 : x * 0.4,
        Math.abs(normal.getZ(i)) > 0.7 ? y * 0.4 : z * 0.4,
      )
    }
    o.geometry = geometry
    sill.push(geometry)
  })
  root.traverse((o) => {
    if (!(o instanceof T.Mesh) || !(o.material instanceof T.MeshStandardMaterial)) return
    const source = o.material
    if (source.name === 'distant') {
      const pane = source.clone()
      changed.set(source, pane)
      o.material = pane
      pane.onBeforeCompile = (shader) => {
        shader.vertexShader =
          'varying vec2 panePos;\n' +
          shader.vertexShader.replace(
            '#include <begin_vertex>',
            '#include <begin_vertex>\npanePos=position.xz;',
          )
        shader.fragmentShader =
          'varying vec2 panePos;\n' +
          shader.fragmentShader.replace(
            '#include <emissivemap_fragment>',
            `
          float blind = smoothstep(.12,.24,fract(panePos.y*5.));
          float curtain = smoothstep(.15,.88,.5+.5*sin(panePos.x*3.6));
          totalEmissiveRadiance *= (.28+.62*curtain)*(.68+.32*blind);
        `,
          )
      }
      return
    }
    if (!['stone', 'moss', 'lime', 'wood', 'redwood'].includes(source.name)) return
    const saved = changed.get(source)
    if (saved) {
      o.material = saved
      return
    }
    const m = source.clone()
    o.material = m
    changed.set(source, m)
    if (m.map) m.map.anisotropy = 4
    if (m.name.endsWith('wood')) {
      m.color.multiply(new T.Color(0.58, 0.63, 0.65))
      return
    }
    const floor = m.name === 'stone'
    m.customProgramCacheKey = () => (floor ? 'hostel-stone' : 'hostel-plaster')
    m.onBeforeCompile = (shader) => {
      shader.vertexShader =
        'varying vec3 metres;\n' +
        shader.vertexShader.replace(
          '#include <begin_vertex>',
          '#include <begin_vertex>\nmetres=(modelMatrix*vec4(position,1.)).xyz;',
        )
      shader.fragmentShader =
        'varying vec3 metres;\n' +
        shader.fragmentShader.replace(
          '#include <map_fragment>',
          '#include <map_fragment>\n' + (floor ? floorDetail : wallDetail),
        )
      if (floor)
        shader.fragmentShader = shader.fragmentShader.replace(
          '#include <roughnessmap_fragment>',
          `
        #include <roughnessmap_fragment>
        roughnessFactor=mix(roughnessFactor,clamp(.73*roughnessFactor+.055+.26*joint+.042*fleck,.23,.74),hall);
      `,
        )
    }
  })
  return () => {
    changed.forEach((m) => m.dispose())
    sill.forEach((g) => g.dispose())
  }
}

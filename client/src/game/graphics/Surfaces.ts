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
  // Thin worn wax on the walking path breaks up long, bright reflections.
  vec2 q=metres.xz;
  float mottling=sin(dot(q,vec2(3.6,6.4))+.74*sin(q.x*8.))+cos(q.x*4.-q.y*2.3)+.47*sin(19.*q.y+sin(q.x*7.));
  float polish=smoothstep(-1.5,1.6,mottling)*smoothstep(.08,.49,edgeShade);
  diffuseColor.rgb*=1.+.028*mottling;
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
  // Plaster runoff stays in wall space as the viewer moves.
  float track=metres.x+metres.z+.003*sin(height*13.);
  float run=sin(track*13.1)+.49*cos(track*32.4)+.31*sin(track*67.7);
  float streak=clamp(run-.36,0.,1.)*(1.-smoothstep(.005,.069,fwidth(track)));
  float damp=streak*(.4+.6*smoothstep(1.8,3.32,height+.18*run));
  float film = dot(diffuseColor.rgb,vec3(.31,.60,.09));
  diffuseColor.rgb = mix(diffuseColor.rgb,vec3(film),.48)*mix(vec3(.51,.81,.89),vec3(.61,.77,.78),wear);
  diffuseColor.rgb *= (.45+.55*base)*(1.-.28*dirt*wear)*(1.-.21*damp);
  diffuseColor.rgb *= 1.-.12*exp(-abs(height-1.375)*68.);
  diffuseColor.rgb *= mix(vec3(.64,.61,.56),vec3(1.),smoothstep(0.,.16,height));
`
// Project the courtyard grille onto the 207 floor. Compute penumbra in
// metres and smooth the pattern with screen derivatives at low resolutions.
const windowSpill = `
  float depthFromGlass=metres.z+7.29;
  vec2 atPane=vec2(metres.x+.34*depthFromGlass,metres.y+.47*depthFromGlass);
  vec2 edgeDistance=vec2(1.62,.86)-abs(atPane-vec2(.0,1.89));
  float opening=smoothstep(-.19,.21,min(edgeDistance.x,edgeDistance.y));
  vec2 bars=abs(fract(atPane/vec2(.76,.27)+.5)-.5)*vec2(.76,.27);
  float blur=.016+.012*max(0.,depthFromGlass)+.49*length(fwidth(atPane));
  float grille=smoothstep(.008,.012+blur,min(bars.x,bars.y));
  float pool=opening*(.27+.73*grille)*smoothstep(1.5,2.54,depthFromGlass)*(1.-smoothstep(5.,6.5,depthFromGlass));
  reflectedLight.indirectDiffuse+=diffuseColor.rgb*vec3(.12,.245,.39)*pool*windowFlux;
`
export function finishSurfaces(root: T.Object3D, windowFlux = { value: 1 }) {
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
      if (floor) {
        shader.uniforms.windowFlux = windowFlux
        shader.fragmentShader =
          'uniform float windowFlux;\n' +
          shader.fragmentShader.replace(
            '#include <lights_fragment_end>',
            '#include <lights_fragment_end>\n' + windowSpill,
          )
        shader.fragmentShader = shader.fragmentShader.replace(
          '#include <roughnessmap_fragment>',
          `
        #include <roughnessmap_fragment>
        roughnessFactor=mix(clamp(roughnessFactor+.038-.058*polish,.29,1.),clamp(.68*roughnessFactor+.135+.26*joint+.042*fleck-.17*polish,.225,.74),hall);
      `,
        )
      }
    }
  })
  return () => {
    changed.forEach((m) => m.dispose())
    sill.forEach((g) => g.dispose())
  }
}

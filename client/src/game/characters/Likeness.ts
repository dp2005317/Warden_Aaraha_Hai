import * as T from 'three'
import { atlas, models } from '../assets'
import { locks } from './Groom'

export type Expression = {
  wet: { value: number }
  blink: { value: number }
  gaze: { value: T.Vector2 }
  spring: { value: number }
}

// Compress incident light before adding the warm bounce. Use the same
// response on both sides of the head / neck seam.
export const skinLighting = `
  vec3 direct = reflectedLight.directDiffuse;
  vec3 skinIrradiance = direct/max(diffuseColor.rgb,vec3(.002));
  float peak = max(max(skinIrradiance.r,skinIrradiance.g),skinIrradiance.b);
  vec3 light = direct/(1.+.39*peak)+reflectedLight.indirectDiffuse;
  float rim = pow(1.-saturate(dot(normal,normalize(vViewPosition))),2.);
  vec3 bounce = diffuseColor.rgb*vec3(.072,.064,.057);
  vec3 shine = reflectedLight.directSpecular+reflectedLight.indirectSpecular;
  outgoingLight = light*(1.+vec3(.18,.064,.034)*rim);
`

function dermis(expression: Expression, role: number) {
  const m = new T.MeshStandardMaterial({
    map: atlas,
    bumpMap: atlas,
    bumpScale: 0.000062,
    roughness: 0.57,
    envMapIntensity: 0.34,
    vertexColors: true,
    side: T.DoubleSide,
  })
  m.customProgramCacheKey = () => 'dermis-' + role
  m.onBeforeCompile = (shader) => {
    shader.uniforms.uWet = expression.wet
    shader.vertexShader =
      'varying vec3 mm;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\n mm = position * 1000.;',
      )
    // The RGB channels carry atlas coverage, cavity occlusion and the lash margin.
    shader.fragmentShader =
      'uniform float uWet; varying vec3 mm;\n' +
      shader.fragmentShader
        .replace(
          '#include <map_fragment>',
          `
        vec3 texel = texture2D(map,vMapUv).rgb;
        vec3 base = ${role === 2 ? 'vec3(.25,.092,.052)' : 'vec3(.291,.119,.067)'};
        float edge = vColor.r;
        float cheek = smoothstep(0.,1.,edge);
        // Wrap a clean cheek sample over the temples and ears in local mm.
        // Fold the coordinates within the sample so no eyes or hair repeat.
        vec2 sideUV = vec2(${[954, 1602, 324][role]}.,${[361, 371, 390][role]}.)+
          vec2(sign(mm.x)*(140.+17.*sin(.075*mm.z+.018*mm.y)),90.+23.*sin(.073*mm.y));
        vec3 temple = texture2D(map,sideUV/vec2(1896.,830.)).rgb;
        vec3 sk = mix(mix(base,temple,.32),texel,cheek);
        float lum = dot(sk,vec3(.28,.6,.12));
        float hairMask = smoothstep(.012,.082,lum);
        // Keep the brow and beard dark as the key moves across the face.
        diffuseColor.rgb = mix(sk, vec3(lum),.13)*vColor.g*.89*(1.-.55*vColor.b);
        float oil = smoothstep(75.,106.,mm.z) * (1.-smoothstep(8.,48.,abs(mm.x))) * hairMask;
        float textureDetail = smoothstep(.0,.1,lum)*(1.-smoothstep(.36,.85,lum));
        float scale = max(length(dFdx(mm)),length(dFdy(mm)));
        vec2 grainUV = floor(mm.xy*2.8+mm.z*.34);
        float grain = fract(52.982*fract(dot(grainUV,vec2(.06711,.00584))))-.5;
        float pore = grain*(1.-smoothstep(.28,.9,scale))*textureDetail;
        diffuseColor.rgb *= 1.+.075*pore;
      `,
        )
        .replace('#include <color_fragment>', '')
        .replace(
          '#include <roughnessmap_fragment>',
          `
        float roughnessFactor = .62+.2*(1.-hairMask)-oil*(.087+.099*uWet)+.094*pore;
      `,
        )
        .replace(
          '#include <normal_fragment_maps>',
          `
        vec3 baseNormal = normal;
        #include <normal_fragment_maps>
        normal = normalize(mix(baseNormal,normal,cheek*(.38+.5*textureDetail)));
      `,
        )
        .replace(
          '#include <opaque_fragment>',
          `
        ${skinLighting}
        outgoingLight += bounce*(.68+.32*vColor.g)+
           mix(.052,.31,hairMask)*vColor.g*shine/(1.+shine*1.8);
        #include <opaque_fragment>
      `,
        )
  }
  return m
}

function corneas(expression: Expression, warden: boolean) {
  const m = new T.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.23,
    envMapIntensity: 0.45,
    side: T.DoubleSide,
  })
  m.customProgramCacheKey = () => 'corneas-' + warden
  m.onBeforeCompile = (shader) => {
    shader.uniforms.uLook = expression.gaze
    shader.uniforms.uBlink = expression.blink
    shader.vertexShader =
      'varying vec2 localEye;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
       localEye=vec2(position.x-sign(position.x)*${warden ? '.0322' : '.0313'},position.y)*1000.;`,
      )
    shader.fragmentShader =
      'varying vec2 localEye; uniform vec2 uLook; uniform float uBlink;\n' +
      shader.fragmentShader
        .replace(
          '#include <color_fragment>',
          `
        vec2 eye = localEye - uLook - vec2(0.,.86);
        float dist = length(eye)*.935;
        float a = atan(eye.y,eye.x);
        float crypt = sin(73.*a+dist*.8)+sin(a*41.-dist)+cos(a*133.+dist*2.);
        float margin = smoothstep(.02,.29,vColor.g)*(1.-smoothstep(.71,.98,vColor.g));
        float shade = (.38+.62*margin)*(.82-.71*smoothstep(.18,.97,vColor.r))*(.69+.31*smoothstep(.0,.16,vColor.r));
        vec3 white = mix(vec3(.172,.056,.033),vec3(.335,.231,.176),margin);
        vec3 brown = vec3(.073,.027,.011)*(1.+.16*crypt)*(1.2-.62*smoothstep(4.,5.45,dist));
        vec3 iris = mix(vec3(.004,.002,.001),brown,smoothstep(2.7,3.17,dist));
        iris *= 1.-.8*smoothstep(4.8,5.95,dist);
        diffuseColor.rgb = mix(iris,white,smoothstep(5.22,6.46,dist))*shade;
      `,
        )
        .replace(
          '#include <opaque_fragment>',
          `
        float glint = 1.-smoothstep(.24,.69,length(eye-vec2(-1.68,1.57)));
        glint += .37*(1.-smoothstep(.12,.42,length(eye-vec2(-.45,1.61))));
        vec3 sheen = reflectedLight.directSpecular+reflectedLight.indirectSpecular;
        vec3 illum = reflectedLight.directDiffuse+reflectedLight.indirectDiffuse;
        outgoingLight = (illum/(1.+5.2*illum)+.079*diffuseColor.rgb+
          shade*sheen/(1.+12.*sheen)+vec3(.44,.55,.67)*glint)*(1.-uBlink);
        #include <opaque_fragment>
      `,
        )
  }
  return m
}

export function bindHead(body: T.Object3D, role: number, far: boolean, expression: Expression) {
  const low = (far && !!models.heads_far) || !models.heads
  const name = ['Hosteler', 'Saboteur', 'Warden'][role] + (low ? '_Far' : '')
  const head = models[low ? 'heads_far' : 'heads'].scene.getObjectByName(name)!.clone()
  const joint = body.getObjectByName('Head')!
  const bind = joint.matrixWorld.clone().invert().multiply(body.getObjectByName('World')!.matrixWorld)
  // Body GLBs retain Z-up bind positions under World. Blender exports each
  // replacement in glTF Y-up coordinates with its origin between the pupils.
  bind.multiply(new T.Matrix4().makeTranslation(0, 0, [1.643, 1.621, 1.666][role]))
  bind.multiply(new T.Matrix4().makeRotationX(Math.PI / 2))
  head.applyMatrix4(bind)
  joint.add(head)
  const morphs: T.Mesh[] = []
  const materials: T.Material[] = []
  // Both Blender exports use the same local axes, UV layout and shape key
  // order. Swap only geometry, keeping one actor, expression and material set.
  const alternate = low ? undefined : models.heads_far?.scene
  const lod: { mesh: T.Mesh; near: T.BufferGeometry; far: T.BufferGeometry }[] = []
  const skin = dermis(expression, role)
  head.traverse((o) => {
    if (!(o instanceof T.Mesh)) return
    const part = o.name.split('_')[0]
    const reduced = alternate?.getObjectByName(o.name + '_Far')
    if (reduced instanceof T.Mesh) lod.push({ mesh: o, near: o.geometry, far: reduced.geometry })
    switch (part) {
      case 'Dermis':
      case 'Ears':
        o.material = skin
        break
      case 'Eyes':
        o.material = corneas(expression, role === 2)
        break
      case 'Locks':
        o.material = locks(expression.spring)
        break
      case 'Rims':
        o.material = new T.MeshStandardMaterial({
          color: 0x947862,
          metalness: 0.69,
          roughness: 0.29,
          side: T.DoubleSide,
        })
        break
      case 'Lenses': {
        const lens = new T.MeshStandardMaterial({
          color: 0x9cb3b7,
          transparent: true,
          opacity: 0.095,
          depthWrite: false,
          roughness: 0.12,
          envMapIntensity: 0.82,
        })
        lens.onBeforeCompile = (shader) => {
          shader.fragmentShader = shader.fragmentShader.replace(
            '#include <opaque_fragment>',
            'diffuseColor.a += .26*pow(1.-abs(dot(normal,normalize(vViewPosition))),3.);\n#include <opaque_fragment>',
          )
        }
        lens.side = T.DoubleSide
        o.material = lens
        break
      }
      default:
        throw Error('Unexpected head part ' + o.name)
    }
    o.castShadow = part !== 'Lenses'
    o.receiveShadow = true
    if (o.morphTargetInfluences) morphs.push(o)
    materials.push(o.material)
  })
  let distant = false
  function setDistance(metres: number) {
    const next = metres > (distant ? 1.93 : 2.32)
    if (next === distant) return
    distant = next
    for (const part of lod) part.mesh.geometry = next ? part.far : part.near
  }
  return { head, morphs, materials, setDistance }
}

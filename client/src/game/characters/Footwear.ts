import * as T from 'three'
import { models } from '../assets'

// Blender exports both lasts in Y-up, centred on the ankle, facing +Z.
// Bake the inverse rest orientation into the shoe, leaving the bone free for IK.
export function fitFootwear(body: T.Object3D, warden: boolean) {
  const source = models.footwear.scene.getObjectByName(warden ? 'DutyBoot' : 'Campus') as T.Mesh
  const finish = new T.MeshStandardMaterial({
    vertexColors: true,
    roughness: warden ? 0.4 : 0.73,
    envMapIntensity: warden ? 0.74 : 0.43,
  })
  finish.customProgramCacheKey = () => 'footwear'
  finish.onBeforeCompile = (shader) => {
    shader.vertexShader =
      'varying vec3 last;\n' +
      shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nlast=position;')
    shader.fragmentShader =
      'varying vec3 last;\n' +
      shader.fragmentShader.replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
        float sole=1.-smoothstep(-.074,-.063,last.y);
        vec2 uvS=vec2(last.z+.6*last.y,last.x+.77*last.y);
        float grit=sin(uvS.x*1440.)*sin(uvS.y*790.)*(1.-smoothstep(.001,.004,length(fwidth(uvS))));
        float wear=smoothstep(.13,.22,last.z);
        float crease=sin(405.*last.z+13.*last.x)*exp(-pow(abs(last.z-.139)*81.,2.));
        diffuseColor.rgb*=(.96+.086*crease+.12*grit+.21*wear)*(1.-.17*sole);
        roughnessFactor=mix(roughnessFactor+.07*crease+.09*grit,.85,sole);
      `,
      )
  }
  const feet = ['FootL', 'FootR'].map((name, i) => {
    const bone = body.getObjectByName(name)!
    const bind = bone.getWorldQuaternion(new T.Quaternion())
    const shoe = new T.Mesh(source.geometry, finish)
    shoe.name = source.name + (i ? 'R' : 'L')
    shoe.quaternion.copy(bind).invert()
    if (i) shoe.scale.x = -1
    shoe.castShadow = shoe.receiveShadow = true
    bone.add(shoe)
    return { bone, bind, shoe }
  })
  return { feet, dispose: () => finish.dispose() }
}

// Shape loose trouser fabric around the calf and gather it above the new collar.
// Work in the shared Z-up bind pose so both the depth and colour passes agree.
export function tailorLegs(geometry: T.BufferGeometry) {
  const pos = geometry.getAttribute('position')
  const smooth = T.MathUtils.smoothstep
  for (let i = 0; i < pos.count; i++) {
    const z = pos.getZ(i)
    if (z >= 0.82) continue
    const x = pos.getX(i),
      y = pos.getY(i)
    const calf = Math.exp(-(((z - 0.326) / 0.092) ** 2))
    const cuff = 1 - smooth(z, 0.13, 0.32)
    const knee = Math.exp(-(((z - 0.51) / 0.068) ** 2))
    const scale = 1 - 0.137 * cuff + 0.058 * calf - 0.045 * knee + 0.027 * cuff * Math.sin(119 * z + 17 * y)
    const axis = Math.sign(x) * 0.127
    pos.setXYZ(i, axis + (x - axis) * scale, y * scale + 0.003 * calf - 0.004 * knee, z + 0.011 * cuff)
  }
}

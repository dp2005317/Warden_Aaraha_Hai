import * as T from 'three'
import { models } from '../assets'

// Coordinates follow the chest in the Z-up bind pose. Straps are held at the
// shoulders. The heavier lower part of the bag lags a turn by a few millimetres.
export function fitPack(body: T.Object3D, spring: { value: number }) {
  const mesh = models.pack.scene.clone()
  const chest = body.getObjectByName('Chest')!
  const handle = new T.Object3D()
  handle.name = 'GripStrap'
  handle.position.set(-0.155, -0.146, 1.347)
  mesh.add(handle)
  mesh.applyMatrix4(chest.matrixWorld.clone().invert().multiply(body.getObjectByName('World')!.matrixWorld))
  const materials: T.Material[] = []
  const strap = body
    .getObjectsByProperty('isSkinnedMesh', true)
    .find((o) => ((o as T.Mesh).material as T.Material).name === 'strap') as T.SkinnedMesh | undefined
  const surface = strap?.material as T.MeshStandardMaterial | undefined
  mesh.traverse((o) => {
    if (!(o instanceof T.Mesh)) return
    const hardware = o.name.startsWith('Hardware'),
      canvas = o.name.startsWith('Canvas')
    const m = new T.MeshStandardMaterial({
      vertexColors: true,
      side: T.DoubleSide,
      roughness: hardware ? 0.33 : canvas ? 0.91 : 0.69,
      metalness: hardware ? 0.72 : 0,
      envMapIntensity: hardware ? 1.25 : 0.39,
      bumpMap: canvas ? (surface?.map ?? null) : null,
      bumpScale: 0.0007,
    })
    m.customProgramCacheKey = () => 'satchel-' + o.name
    m.onBeforeCompile = (shader) => {
      shader.uniforms.uSway = spring
      shader.vertexShader =
        'uniform float uSway; varying vec3 rest;\n' +
        shader.vertexShader.replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
        rest=position;
        float weight=(1.-smoothstep(1.05,1.45,position.z))*smoothstep(.02,.24,position.y);
        transformed.x+=weight*uSway*.015;
        transformed.y+=weight*abs(uSway)*.006;`,
        )
      if (!canvas) return
      shader.fragmentShader =
        'varying vec3 rest;\n' +
        shader.fragmentShader.replace(
          '#include <color_fragment>',
          `#include <color_fragment>
        vec2 fabric=vec2(rest.x+.38*rest.y,rest.z+.67*rest.y);
        vec2 threads=fabric*4100.;
        vec2 wave=sin(threads)*(1.-smoothstep(vec2(1.),vec2(4.),fwidth(threads)));
        float weave=.09*(wave.x+wave.y)+.055*wave.x*wave.y;
        vec3 grain=vec3(.03);
        #ifdef USE_BUMPMAP
        grain=texture2D(bumpMap,fabric*3.5).rgb;
        #endif
        float ridge=pow(1.-abs(dot(normalize(vNormal),normalize(vViewPosition))),2.);
        float pocket=1.-.36*exp(-pow(abs(rest.z-1.294)*44.,2.))*smoothstep(.21,.28,rest.y);
        diffuseColor.rgb*=(1.01+weave+ridge*.74+grain.r*3.2)*pocket;
        `,
        )
    }
    o.material = m
    o.castShadow = canvas
    o.receiveShadow = true
    materials.push(m)
  })
  chest.add(mesh)
  return {
    mesh,
    dispose() {
      for (const m of materials) m.dispose()
    },
  }
}

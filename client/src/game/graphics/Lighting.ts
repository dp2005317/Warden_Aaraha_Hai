import { Mesh, MeshStandardMaterial, ShaderChunk, type Object3D } from 'three'

// Three unrolls the scene's entire light list in every PBR program. Reject
// inactive and out-of-range lamps before normalization, shadow taps and GGX.
// Keep the number of slots fixed so toggling a phone doesn't relink materials.
export function localLights(source: string) {
  for (const name of ['pointLight', 'spotLight']) {
    const start = source.indexOf(name + ' = ' + name + 's[ i ];')
    const end = source.indexOf('#pragma unroll_loop_end', start)
    if (start < 0 || end === -1) continue
    const loop = source.slice(start, end)
    const begin = loop.indexOf('get' + (name === 'pointLight' ? 'Point' : 'Spot') + 'LightInfo(')
    const last = loop.lastIndexOf('}')
    if (begin < 0 || last < begin) continue
    const info = loop.indexOf(';', begin) + 1
    if (!info) continue
    // The stock point lamps all use inverse square falloff. Compute the same
    // attenuation using squared distance, retaining the generic decay path.
    const lighting =
      name === 'pointLight'
        ? `
      if(pointLight.decay==2. && pointLight.distance>0.){
        float cutoff=distanceSq / (pointLight.distance * pointLight.distance);
        float windowFactor = saturate(1.-cutoff*cutoff);
        directLight.color=pointLight.color * (windowFactor*windowFactor/max(distanceSq,.01));
        directLight.direction=offsetToLamp * inversesqrt(max(distanceSq,1.e-12));
        directLight.visible=true;
      }else{
        ${loop.slice(begin, info)}
      }`
        : loop.slice(begin, info)
    const body = loop.slice(info, last)
    source =
      source.slice(0, start) +
      loop.slice(0, begin) +
      `
      if (any(greaterThan(${name}.color,vec3(0.)))) {
        vec3 offsetToLamp = ${name}.position - geometryPosition;
        float distanceSq = dot(offsetToLamp,offsetToLamp);
        if (dot(geometryNormal,offsetToLamp)>0. && (${name}.distance == 0. || distanceSq < ${name}.distance * ${name}.distance)) {
          ${lighting}
          if (directLight.visible) { ${body} }
        }
      }
      ` +
      source.slice(start + last)
  }
  return source
}
const fragment = localLights(ShaderChunk.lights_fragment_begin)
const installed = new WeakSet<MeshStandardMaterial>()
export function lightMaterials(root: Object3D) {
  root.traverse((o) => {
    if (!(o instanceof Mesh)) return
    const m = o.material
    if (!(m instanceof MeshStandardMaterial) || 'isMeshPhysicalMaterial' in m || installed.has(m)) return
    installed.add(m)
    const original = m.onBeforeCompile
    const key = m.customProgramCacheKey()
    m.customProgramCacheKey = () => key + '/local'
    m.onBeforeCompile = function (shader, renderer) {
      original.call(this, shader, renderer)
      shader.fragmentShader = shader.fragmentShader.replace('#include <lights_fragment_begin>', fragment)
    }
    m.needsUpdate = true
  })
}

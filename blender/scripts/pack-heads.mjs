import { NodeIO } from '@gltf-transform/core'
import { ALL_EXTENSIONS, EXTMeshoptCompression } from '@gltf-transform/extensions'
import { MeshoptEncoder } from 'meshoptimizer'
await MeshoptEncoder.ready
const io = new NodeIO()
  .registerExtensions(ALL_EXTENSIONS)
  .registerDependencies({ 'meshopt.encoder': MeshoptEncoder })
for (const name of ['heads', 'heads_far', 'hand', 'pack']) {
  const doc = await io.read('blender/exports/' + name + '.glb')
  for (const mesh of doc.getRoot().listMeshes()) {
    const prim = mesh.listPrimitives()[0]
    if (!prim.getAttribute('COLOR_0') || !prim.getAttribute('TEXCOORD_0'))
      throw Error('Missing head attributes')
    // Snap to a shared grid before Meshopt. The eyes and lids must still
    // meet at every blink value. Position precision is about 4 micrometres.
    for (const shape of [prim, ...prim.listTargets()]) {
      for (const semantic of shape.listSemantics()) {
        const attr = shape.getAttribute(semantic)
        const values = attr.getArray()
        if (semantic === 'COLOR_0') {
          if (name !== 'hand' && values instanceof Float32Array)
            attr.setArray(Uint8Array.from(values, (x) => Math.round(255 * x))).setNormalized(true)
        } else if (values instanceof Float32Array) {
          const grid = { POSITION: 262144, NORMAL: 2048, TEXCOORD_0: 32768 }[semantic]
          if (grid) for (let i = 0; i < values.length; i++) values[i] = Math.round(values[i] * grid) / grid
        }
      }
    }
  }
  doc
    .createExtension(EXTMeshoptCompression)
    .setRequired(true)
    .setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.QUANTIZE })
  await io.write(
    'client/public/models/' + (name.startsWith('heads') ? 'portraits/' : 'equipment/') + name + '.glb',
    doc,
  )
}

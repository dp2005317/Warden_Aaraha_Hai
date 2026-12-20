import { join } from 'node:path'
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { NodeIO } from '@gltf-transform/core'
import { ALL_EXTENSIONS, EXTMeshoptCompression } from '@gltf-transform/extensions'
import { MeshoptEncoder } from 'meshoptimizer'
await MeshoptEncoder.ready
const io = new NodeIO()
  .registerExtensions(ALL_EXTENSIONS)
  .registerDependencies({ 'meshopt.encoder': MeshoptEncoder })
const source = process.env.WARDEN_ASSETS || '../WARDEN-Block-C-Full/assets'
const read = (name) => JSON.parse(readFileSync(join(source, name)))
const destination = process.env.WARDEN_PACKAGE || '.'
const output = join(destination, 'client/public') + '/'
for (const [path, hash] of Object.entries(read('animations/sha256.json'))) {
  const buf = readFileSync(join(source, path))
  if (createHash('sha256').update(buf).digest('hex') !== hash || buf.toString('ascii', 0, 4) !== 'glTF')
    throw Error('Check ' + path)
  if (
    !/^models\/(environment\/complete_hostel|contraband\/|characters\/|equipment\/(student_phone|warden_torch))/.test(
      path,
    )
  )
    continue
  mkdirSync(output + path.slice(0, path.lastIndexOf('/')), { recursive: true })
  const doc = await io.readBinary(buf)
  // The source's east legs and cross brace were batched in drawer-local coordinates.
  // Translate just those vertices into the desk frame. Never write to the source asset.
  if (path.includes('complete_hostel')) {
    const drawer = doc
      .getRoot()
      .listNodes()
      .find((n) => n.getName() === 'Drawer_-1')
    const [dx, dy, dz] = drawer.getTranslation()
    for (const primitive of drawer.getMesh().listPrimitives()) {
      const pos = primitive.getAttribute('POSITION')
      for (let i = 0; i < pos.getCount(); i++) {
        const [x, y, z] = pos.getElement(i, [])
        if (x > 1) pos.setElement(i, [x - dx, y - dy, z - dz])
      }
    }
  }
  doc
    .createExtension(EXTMeshoptCompression)
    .setRequired(true)
    .setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.QUANTIZE })
  await io.write(output + path, doc)
}
const round = (f) => Math.round(f * 10000) / 10000
const boxes = read('collisions/bounds.json').map(({ name, parent, trigger, size: [w, d, h], world: m }) => ({
  name: name.slice(4),
  parent,
  trigger,
  x: round(m[0][3]),
  y: round(m[2][3]),
  z: round(-m[1][3]),
  w: round(w),
  h: round(h),
  d: round(d),
  a: round(Math.atan2(m[1][0], m[0][0])),
}))
for (const b of boxes)
  if (b.parent === 'Drawer_-1' && b.name.startsWith('Leg')) {
    b.parent = 'Study_table'
    b.x = 1.237
    b.y = 0.38
    b.z = round(b.z - 0.47)
  }
mkdirSync(join(destination, 'shared'), { recursive: true })
writeFileSync(join(destination, 'shared/bounds.json'), JSON.stringify(boxes, null, 1))
console.log('Verified GLB checksums and prepared ' + boxes.length + ' native collision proxies')

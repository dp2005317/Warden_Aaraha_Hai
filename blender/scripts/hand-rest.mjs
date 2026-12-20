// node --import tsx blender/scripts/hand-rest.mjs
import { mkdirSync, writeFileSync } from 'node:fs'
import { MeshStandardMaterial, Vector3 } from 'three'
import { buildHand } from '../../client/src/game/firstPerson/Hand.ts'

// Use the same joint positions and dimensions as the lightweight in-game rig.
const { mesh } = buildHand(new MeshStandardMaterial(), true)
const { position, skinIndex, skinWeight, color } = mesh.geometry.attributes
const bones = mesh.skeleton.bones.map((b, i) => [
  b.name || 'Wrist',
  mesh.skeleton.bones.indexOf(b.parent),
  b.getWorldPosition(new Vector3()).toArray(),
])
const vertices = []
for (let i = 0; i < position.count; i++) {
  vertices.push([
    position.getX(i),
    position.getY(i),
    position.getZ(i),
    skinIndex.getX(i),
    skinIndex.getY(i),
    skinWeight.getY(i),
    color.getX(i),
    color.getY(i),
    color.getZ(i),
  ])
}
mkdirSync('blender/exports', { recursive: true })
writeFileSync(
  'blender/exports/rest.json',
  JSON.stringify({ bones, vertices, triangles: [...mesh.geometry.index.array] }),
)

import { test } from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import { ShoulderCamera } from '../client/src/game/thirdPerson/ShoulderCamera'
import { buildHand, grips } from '../client/src/game/firstPerson/Hand'
import { solve } from '../client/src/game/animation/TwoBone'
import { hinge, ray } from '../shared/scene'

test('both hand resolutions have five articulated chains with normalized weights', () => {
  for (const detail of [true, false]) {
    const hand = buildHand(new T.MeshStandardMaterial(), detail)
    const { skeleton, geometry } = hand.mesh
    assert.equal(skeleton.bones.length, 17)
    const weights = geometry.attributes.skinWeight
    for (let i = 0; i < weights.count; i++) assert(Math.abs(weights.getX(i) + weights.getY(i) - 1) < 1e-5)
    const positions = new Set<string>()
    for (const grip of grips) {
      hand.pose(grip.curl)
      hand.mesh.updateMatrixWorld()
      for (const digit of ['Index', 'Middle', 'Ring', 'Little', 'Thumb']) {
        const tip = skeleton.getBoneByName(digit + '3')!
        assert.equal(tip.parent!.name, digit + '2')
        assert(tip.matrixWorld.elements.every(Number.isFinite))
      }
      positions.add(skeleton.getBoneByName('Index3')!.matrixWorld.elements.join(','))
    }
    assert.equal(positions.size, grips.length)
    hand.dispose()
  }
})
test('arm IK preserves segment lengths and reaches a feasible grip', () => {
  const parent = new T.Group(),
    arm = new T.Bone(),
    elbow = new T.Bone(),
    wrist = new T.Bone()
  parent.add(arm)
  arm.add(elbow)
  elbow.add(wrist)
  elbow.position.y = -0.31
  wrist.position.y = -0.27
  const target = new T.Vector3(0.1, -0.28, -0.35)
  solve(wrist, target, new T.Vector3(1, -1, 0))
  assert(wrist.getWorldPosition(new T.Vector3()).distanceTo(target) < 1e-5)
  solve(wrist, new T.Vector3(3, -4, 0), new T.Vector3(0, 0, 1))
  assert(wrist.getWorldPosition(new T.Vector3()).length() <= 0.58)
})
test('camera retracts immediately when the door closes and recovers gradually', () => {
  const cam = new T.PerspectiveCamera(),
    shoulder = new ShoulderCamera()
  function step(open: number) {
    cam.position.set(0.34, 1.62, -0.84)
    cam.rotation.set(0, 0, 0)
    const wall = hinge(0, open)
    const from = cam.position.clone()
    shoulder.update(cam, [wall], true, 1, 0.016)
    assert(ray(from, cam.position.clone().sub(from), wall, 0.12) > 1)
    return shoulder.distance
  }
  for (let i = 0; i < 60; i++) step(1)
  assert(shoulder.distance > 1.1 && shoulder.distance < 1.3)
  const close = step(0)
  assert(close < 0.85)
  const recover = step(1)
  assert(recover > close && recover < 1.4)
})

test('wrist blends the continuous forearm into the palm under load', () => {
  const hand = buildHand(new T.MeshStandardMaterial(), true)
  const { mesh } = hand
  hand.pose(1.02, false, 0)
  hand.forearm.rotation.x = 1.12
  mesh.updateMatrixWorld()
  const { skinIndex, skinWeight, position } = mesh.geometry.attributes
  let blended = 0
  for (let i = 0; i < position.count; i++) {
    if (skinIndex.getY(i) !== 16 || skinWeight.getY(i) === 0 || skinWeight.getY(i) === 1) continue
    const v = mesh.applyBoneTransform(i, new T.Vector3().fromBufferAttribute(position, i))
    assert(v.length() > 0.015 && v.length() < 0.065)
    blended++
  }
  assert(blended > 200)
  hand.dispose()
})

test('both shoulders converge on the same point and release to the original eye', () => {
  const camera = new T.PerspectiveCamera(58, 16 / 9, 0.032, 39)
  const rig = new ShoulderCamera()
  function step(side: number, enabled = true) {
    camera.position.set(0, 1.62, 0)
    camera.rotation.set(0, 0, 0)
    camera.fov = 58
    camera.updateProjectionMatrix()
    return rig.update(camera, [], enabled, side, 1 / 60)
  }
  for (const side of [1, -1]) {
    for (let i = 0; i < 75; i++) step(side)
    assert(camera.position.x * side > 0.27)
    assert(camera.fov < 50 && camera.fov > 43)
    const mark = new T.Vector3(0, 1.62, -5).project(camera)
    assert(Math.hypot(mark.x, mark.y) < 0.0001)
  }
  for (let i = 0; i < 75; i++) step(-1, false)
  assert(camera.position.equals(new T.Vector3(0, 1.62, 0)))
  assert.equal(camera.fov, 58)
})

test('switching views moves continuously even before the head clears the camera', () => {
  const camera = new T.PerspectiveCamera(58, 16 / 9, 0.032, 39)
  const rig = new ShoulderCamera()
  let previous = 0
  for (let i = 0; i < 140; i++) {
    camera.position.set(0, 1.62, 0)
    camera.rotation.set(0, 0, 0)
    camera.fov = 58
    const outside = rig.update(camera, [], i < 65, 1, 1 / 60)
    const distance = camera.position.distanceTo(new T.Vector3(0, 1.62, 0))
    assert.ok(Math.abs(distance - previous) < 0.26)
    if (distance < 0.48) assert.equal(outside, false)
    if (i === 2) assert.ok(distance > 0 && distance < 0.49)
    previous = distance
  }
  assert.equal(previous, 0)
})

test('local steps follow distance and camera motion can be turned off', async () => {
  const { Locomotion } = await import('../client/src/game/firstPerson/Locomotion')
  for (const hz of [30, 60, 120]) {
    const rig = new Locomotion()
    const player = {
      x: 0,
      y: 0,
      z: 0,
      vx: 0,
      vz: -2.25,
      yaw: 0,
      crouch: false,
      gait: 0,
    } as import('../shared/game').Player
    rig.update(player, 1 / hz, 0, true)
    for (let frame = 1; frame <= hz; frame++) {
      player.z = (-2.25 * frame) / hz
      const result = rig.update(player, 1 / hz, frame / hz, true)
      assert.ok(Math.abs(result.gait - (((2.25 * frame) / hz / 1.54) % 1)) < 0.0001)
      assert.ok(Math.abs(rig.height - 1.62) < 0.016)
    }
    player.crouch = true
    for (let i = 0; i < hz; i++) rig.update(player, 1 / hz, i / hz, false)
    assert.equal(rig.bob, 0)
    assert.equal(rig.roll, 0)
    assert.equal(rig.fovKick, 0)
    assert.ok(Math.abs(rig.height - 1.02) < 0.001)
  }
})

async function loadAsset(name: string) {
  const { GLTFLoader } = await import('three/addons/loaders/GLTFLoader.js')
  const { MeshoptDecoder } = await import('three/addons/libs/meshopt_decoder.module.js')
  const { readFileSync } = await import('node:fs')
  const bytes = readFileSync('client/public/models/' + name + '.glb')
  return (
    await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).parseAsync(Uint8Array.from(bytes).buffer, '')
  ).scene
}

test('Blender palm skin uses all five digits and independent wrist skeletons', async () => {
  const palm = (await loadAsset('equipment/hand')).getObjectByName('Palm_Hand') as T.SkinnedMesh
  const skin = new T.MeshStandardMaterial()
  const a = buildHand(skin, true, palm)
  const b = buildHand(skin, true, palm)
  assert.equal(a.mesh.geometry, palm.geometry)
  assert.notEqual(a.mesh.skeleton, b.mesh.skeleton)
  assert.equal(a.mesh.skeleton.bones.length, 17)
  const p = palm.geometry.getAttribute('position')
  assert.ok(p.count > 5000)
  for (const [key, grip] of grips.entries()) {
    a.pose(grip.curl, false, key)
    a.mesh.updateMatrixWorld()
    for (let j = 0; j < p.count; j += 11) {
      const v = a.mesh.applyBoneTransform(j, new T.Vector3().fromBufferAttribute(p, j))
      assert.ok(v.length() < 0.33)
    }
  }
  a.dispose()
  b.dispose()
  skin.dispose()
})

test('packed heads expose matched eyelids and four expressions on both levels', async () => {
  for (const suffix of ['', '_far']) {
    const scene = await loadAsset('portraits/heads' + suffix)
    for (const role of ['Warden', 'Saboteur', 'Hosteler']) {
      const root = scene.getObjectByName(role + (suffix ? '_Far' : ''))!
      assert.ok(root)
      const find = (prefix: string) => root.children.find((o) => o.name.startsWith(prefix)) as T.Mesh
      assert.deepEqual(Object.keys(find('Dermis').morphTargetDictionary!), [
        'Blink',
        'Alarm',
        'Scowl',
        'JawOpen',
      ])
      assert.equal(find('Eyes').morphTargetDictionary!.Blink, 0)
      assert.ok(find('Locks').geometry.hasAttribute('color'))
      assert.equal(!!find('Rims'), role === 'Saboteur')
    }
  }
  const bag = await loadAsset('equipment/pack')
  for (const part of ['Binding', 'Canvas', 'Hardware']) assert.ok(bag.getObjectByName(part + '_Satchel'))
})

test('both shoulders retract before passing through the Warden and recover when he moves away', () => {
  const local = { x: 0, z: 0, online: true, warden: false } as import('../shared/game').Player
  const guard = { ...local, z: 0.76, warden: true }
  for (const side of [-1, 1]) {
    const cam = new T.PerspectiveCamera(),
      rig = new ShoulderCamera()
    function step(z: number) {
      guard.z = z
      cam.position.set(0, 1.62, 0)
      cam.rotation.set(0, 0, 0)
      rig.update(cam, [], true, side, 1 / 60, [local, guard], local)
      return rig.distance
    }
    for (let i = 0; i < 60; i++) step(3)
    assert(rig.distance > 1.1)
    assert(step(0.76) < 0.49)
    assert(Math.hypot(cam.position.x, cam.position.z - guard.z) > 0.42)
    for (let i = 0; i < 60; i++) step(3)
    assert(rig.distance > 1.1)
  }
})

test('a standing teammate blocks either shoulder but a crouching teammate below the boom does not', () => {
  for (const side of [-1, 1]) {
    const local = {
      id: 'self',
      online: true,
      warden: false,
      x: 0,
      y: 0,
      z: 0,
    } as import('../shared/game').Player
    const friend = { ...local, id: 'other', z: 0.81, x: side * 0.24 }
    const camera = new T.PerspectiveCamera()
    const rig = new ShoulderCamera()
    const frame = () => {
      camera.position.set(0, 1.62, 0)
      camera.rotation.set(0, 0, 0)
      camera.fov = 58
      rig.update(camera, [], true, side, 1 / 60, [{ ...local }, friend], local)
    }
    friend.crouch = true
    for (let n = 0; n < 60; n++) frame()
    assert.ok(rig.distance > 1.1)
    friend.crouch = false
    frame()
    assert.ok(rig.distance < 0.49)
    friend.online = false
    for (let n = 0; n < 60; n++) frame()
    assert.ok(rig.distance > 1.1)
  }
})

test('a dropped item has a contact shadow only on a support under the prop', async () => {
  const { contactHeight } = await import('../client/src/game/graphics/Contact')
  const desk = { x: 1, y: 0.8, z: 1, w: 1, h: 0.1, d: 0.6, a: 0.72, name: 'Table' }
  const p = { x: 1, y: 1, z: 1 },
    size = { w: 0.1, h: 0.3, d: 0.1 }
  const q = new T.Quaternion()
  const resting = contactHeight(p, q, size, [desk])
  assert.ok(Math.abs(resting.height - 0.854) < 0.001)
  assert.equal(resting.weight, 1)
  assert.equal(contactHeight({ ...p, x: 2 }, q, size, [desk]).weight, 0)
  q.setFromAxisAngle(new T.Vector3(0, 0, 1), Math.PI / 2)
  assert.ok(contactHeight(p, q, size, [desk]).weight < 1)
  assert.equal(contactHeight({ ...p, x: 2, y: 0.05 }, q, size, [desk]).weight, 1)
})

test('storm light follows the thunder track with bounded, isolated swells', async () => {
  const { skyLight } = await import('../client/src/game/graphics/Weather')
  assert.equal(skyLight(0), 0)
  assert.ok(skyLight(25.9) > 0.8)
  assert.equal(skyLight(28), 0)
  for (let i = 0; i < 860; i++) {
    const level = skyLight(i / 10)
    assert.ok(level >= 0 && level <= 1)
  }
})

test('distant hand detail uses the same skin and restores the original palm', async () => {
  const { prepareDetail, gearDetail } = await import('../client/src/game/graphics/Detail')
  const root = await loadAsset('equipment/hand'),
    palm = root.getObjectByName('Palm_Hand') as T.SkinnedMesh
  const near = palm.geometry
  await prepareDetail([root])
  const setDistance = gearDetail([palm])
  setDistance(3)
  assert(palm.geometry.index!.count < near.index!.count)
  assert.equal(palm.geometry.getAttribute('skinWeight'), near.getAttribute('skinWeight'))
  assert.equal(palm.geometry.getAttribute('normal'), near.getAttribute('normal'))
  setDistance(2.18)
  assert.notEqual(palm.geometry, near)
  setDistance(1.9)
  assert.equal(palm.geometry, near)
})

test('both Blender lasts have ankle origins, toe spring and vertex finish', async () => {
  const root = await loadAsset('equipment/footwear')
  for (const name of ['Campus', 'DutyBoot']) {
    const geo = (root.getObjectByName(name) as T.Mesh).geometry
    geo.computeBoundingBox()
    const { min, max } = geo.boundingBox!
    assert(Math.abs(min.y + 0.098) < 0.006)
    assert(max.z > 0.2 && min.z < -0.07 && max.x - min.x < 0.15)
    assert(geo.hasAttribute('color'))
    const positions = geo.attributes.position
    for (let i = 0; i < positions.count; i++)
      if (positions.getZ(i) > 0.21) assert(positions.getY(i) > min.y + 0.006)
  }
})

test('shards settle deterministically on reconnect and stop streaming transforms', async () => {
  const { brokenGlass } = await import('../client/src/game/graphics/Glass')
  const { solids } = await import('../shared/scene')
  const item = {
    id: 5,
    state: 'EXPOSED' as const,
    brokenAt: 300,
    x: 0,
    y: 0.028,
    z: -3.72,
    rot: [0, 0, 0, 1] as [number, number, number, number],
    owner: '',
    spot: '',
  }
  const boxes = solids(Array(9).fill(0))
  const fixture = brokenGlass()
  fixture.update(item, 0.13, boxes)
  const mesh = fixture.group.children[0] as T.InstancedMesh
  const airborne = mesh.instanceMatrix.array.slice()
  fixture.update(item, 0.85, boxes)
  assert.notDeepEqual(airborne, mesh.instanceMatrix.array)
  const settled = mesh.instanceMatrix.version
  fixture.update(item, 5, boxes)
  assert.equal(settled, mesh.instanceMatrix.version)
  const late = brokenGlass()
  late.update(item, 6, boxes)
  assert.deepEqual(
    mesh.instanceMatrix.array,
    (late.group.children[0] as T.InstancedMesh).instanceMatrix.array,
  )
  fixture.dispose()
  late.dispose()
})

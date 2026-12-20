import { FrameBudget, renderRatio } from '../client/src/game/graphics/FrameBudget'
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

test('distant shoes share vertex data and return to full detail up close', async () => {
  const { prepareDetail, gearDetail } = await import('../client/src/game/graphics/Detail')
  const shoes = await loadAsset('equipment/footwear')
  await prepareDetail([shoes])
  for (const name of ['DutyBoot', 'Campus']) {
    const shoe = shoes.getObjectByName(name) as T.Mesh
    const full = shoe.geometry
    const step = gearDetail([shoe], true)
    step(1.8)
    assert.equal(shoe.geometry.attributes.position, full.attributes.position)
    assert(shoe.geometry.index!.count < full.index!.count)
    step(1.5)
    assert.notEqual(shoe.geometry, full)
    step(1.2)
    assert.equal(shoe.geometry, full)
  }
})

test('frame budget ignores one hitch, sheds sustained work and recovers with headroom', () => {
  const budget = new FrameBudget()
  function run(hz: number, seconds: number) {
    for (let i = 0; i < hz * seconds; i++) budget.update(1 / hz)
  }
  run(60, 2)
  budget.update(0.21)
  run(60, 4)
  assert.equal(budget.scale, 1)
  run(26, 4)
  assert(budget.scale < 0.8 && budget.economy)
  run(60, 32)
  assert.equal(budget.scale, 1)
  assert(!budget.economy)
  assert.equal(renderRatio(100, 1, 844, 390, true), 1)
  assert(renderRatio(130, 1, 1280, 1024, true) < 0.9)
  assert.equal(renderRatio(130, 1, 1920, 1080, false), 1.3)
})

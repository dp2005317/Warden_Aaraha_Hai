import * as T from 'three'
import { useFrame } from '@react-three/fiber'
import { useEffect, useMemo } from 'react'
import { Actor } from '../actors'
import { models } from '../assets'
import { useSettings } from '../../stores/settings'
import type { Player } from '../../../../shared/game'
import { hinge } from '../../../../shared/scene'
import { rain } from './Atmosphere'

// Move the existing enamel plate and its raised lettering toward the latch for this tight shot.
function numberPlate(door: T.Object3D) {
  const owned: T.BufferGeometry[] = []
  door.traverse((o) => {
    if (!(o instanceof T.Mesh) || !['linen', 'iron', 'brass'].includes(o.material.name)) return
    const g = o.geometry.clone()
    const a = g.attributes.position,
      n = g.attributes.normal
    for (let i = 0; i < a.count; i++) {
      const x = a.getX(i),
        y = a.getY(i),
        z = a.getZ(i)
      if (x > 0.56 && x < 0.96 && y > 0 && Math.abs(z - 1.845) < 0.11) {
        a.setXYZ(i, 1.51 + (y - 0.025) * 0.36, -0.034 - (x - 0.76) * 0.283, 1.531 + (z - 1.845) * 0.31)
        n.setXYZ(i, n.getY(i), -n.getX(i), n.getZ(i))
      }
    }
    o.geometry = g
    g.computeBoundingSphere()
    owned.push(g)
  })
  return () => owned.forEach((g) => g.dispose())
}
export function MenuScene({ lens }: { lens: T.Vector2 }) {
  const motion = useSettings((s) => s.motion)
  const stage = useMemo(() => {
    const set = models.complete_hostel.scene.clone()
    const door = set.getObjectByName('Door207_Hinge')!
    set.getObjectByName('Threshold_207')!.position.add(new T.Vector3(-0.138, -0.392, 0))
    const p: Player = {
      id: 'menu',
      name: 'Warden',
      warden: true,
      skin: 0,
      y: 0,
      x: 0.41,
      z: 0.27,
      yaw: 0.1,
      pitch: -0.34,
      flash: true,
      action: 'Peek_through_door',
      actionAt: 0,
      online: true,
      crouch: false,
      stamina: 100,
      escaped: false,
      vx: 0,
      vz: 0,
      ack: 0,
      caught: false,
    }
    const actor = new Actor(p)
    const rim = new T.PointLight(0xff1806, 9, 4)
    rim.position.set(0.02, 2, 1.05)
    const fill = new T.PointLight(0xffae76, 0.73, 2.8)
    fill.position.set(0.87, 1.47, -0.61)
    const cool = new T.PointLight(0x95bad5, 0.62, 3.4)
    cool.position.set(-0.21, 2.01, -1.13)
    const torch = new T.SpotLight(0xffc283, 15, 5, 0.37, 0.65)
    torch.castShadow = true
    torch.shadow.mapSize.setScalar(512)
    torch.shadow.normalBias = 0.004
    const storm = rain(420)
    set.traverse((o) => {
      if (o instanceof T.Mesh) o.castShadow = o.receiveShadow = true
    })
    const group = new T.Group()
    group.add(set, actor.root, rim, fill, cool, torch, torch.target, storm.mesh)
    return { group, p, actor, door, rim, torch, storm, clear: numberPlate(door) }
  }, [])
  useEffect(
    () => () => {
      stage.clear()
      stage.actor.dispose()
      stage.storm.dispose()
      stage.torch.dispose()
    },
    [stage],
  )
  useFrame(({ camera, clock }, delta) => {
    const { p, actor, door, rim, torch, storm } = stage
    const t = motion ? clock.elapsedTime : 2.2
    const open = 0.434 + 0.009 * Math.sin(t * 0.63)
    const b = hinge(0, open)
    door.rotation.z = b.a
    const edge = new T.Vector3(0.807, 0.237, -0.092)
      .applyAxisAngle(new T.Vector3(0, 1, 0), b.a)
      .add(new T.Vector3(b.x - 0.138, b.y, b.z + 0.392))
    p.x = 0.471 + 0.022 * Math.sin(t * 0.73)
    p.pitch = -0.38 + 0.08 * Math.cos(t * 0.87)
    p.yaw = 0.035 + 0.04 * Math.sin(t * 0.53)
    p.actionAt = t * 1000 - 645 - 57 * Math.cos(t * 0.74)
    actor.frame(p, t * 1000, Math.min(0.06, delta), -1, [], [open], false, false, 0.86, motion, edge)
    rim.intensity = 8 + Math.sin(t * 8) * 0.36 + (Math.cos(t * 2.44) > 0.985 ? -5 : 0)
    storm.time.value = t
    const lamp = actor.holding.torch
    torch.position.set(0, 0, 0.155).applyQuaternion(lamp.quaternion).add(lamp.position)
    torch.target.position.set(0.96 + Math.sin(t * 0.62) * 0.56, 0.45, -1.9)
    camera.position.set(0.546 + Math.sin(t * 0.29) * 0.023, 1.44 + 0.01 * Math.cos(t * 0.72), -1.21)
    camera.lookAt(0.68, 1.384, 0.01)
    camera.updateMatrixWorld()
    const at = torch.position.clone().project(camera)
    lens.set(at.x * 0.5 + 0.5, at.y * 0.5 + 0.5)
  })
  return (
    <>
      <color attach="background" args={['#060606']} />
      <fogExp2 attach="fog" args={['#100709', 0.13]} />
      <ambientLight intensity={0.105} />
      <primitive object={stage.group} dispose={null} />
    </>
  )
}

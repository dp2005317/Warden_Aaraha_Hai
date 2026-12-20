import R from '@dimforge/rapier3d-compat'
import {
  advance,
  clamp,
  eye,
  look,
  velocity,
  type Input,
  type Item,
  type Player,
  type Point,
} from '../../shared/game'
import {
  limitTravel,
  fixed,
  local,
  hinge,
  hingeNames,
  wing,
  horizontalDistance,
  items,
  pads,
  type Box,
} from '../../shared/scene'

export const ready = R.init()
const dt = 1 / 60
const rotation = (a: number) => ({ x: 0, y: Math.sin(a / 2), z: 0, w: Math.cos(a / 2) })
const boxDesc = (b: Box) =>
  R.ColliderDesc.cuboid(b.w / 2, b.h / 2, b.d / 2)
    .setTranslation(b.x, b.y, b.z)
    .setRotation(rotation(b.a))
const shape = (crouch: boolean) => new R.Capsule(crouch ? 0.29 : 0.59, 0.3)
const half = (crouch: boolean) => (crouch ? 0.59 : 0.89)
export class Physics {
  world = new R.World({ x: 0, y: -9.81, z: 0 })
  controller = this.world.createCharacterController(0.009)
  characters = new Map<string, R.Collider>()
  bodies: R.RigidBody[] = []
  doors: R.Collider[] = []
  surfaces = new Map<number, string>()
  dropped = new Map<number, { loud: boolean; at: number }>()
  queue = new R.EventQueue(true)
  private angles = hingeNames.map(() => 0)
  constructor(
    private players: Player[],
    inventory: Item[],
  ) {
    this.world.timestep = dt
    this.world.maxCcdSubsteps = 3
    for (const b of fixed) {
      const c = this.world.createCollider(boxDesc(b).setFriction(0.75))
      this.surfaces.set(c.handle, b.name)
    }
    this.doors = hingeNames.map((_, i) => this.world.createCollider(boxDesc(hinge(i, 0))))
    this.controller.enableAutostep(0.105, 0.24, false)
    this.controller.enableSnapToGround(0.1)
    this.controller.setApplyImpulsesToDynamicBodies(false)
    for (const p of this.players) {
      const c = this.world.createCollider(
        new R.ColliderDesc(shape(false)).setTranslation(p.x, 0.9, p.z).setSensor(true),
      )
      this.characters.set(p.id, c)
    }
    for (const i of inventory) {
      const m = items[i.id]
      const body = this.world.createRigidBody(
        R.RigidBodyDesc.dynamic()
          .setTranslation(i.x, i.y, i.z)
          .setRotation(rotation(2 * Math.atan2(i.rot[1], i.rot[3])))
          .setCanSleep(true)
          .setCcdEnabled(true)
          .setLinearDamping(0.32)
          .setAngularDamping(0.95),
      )
      const desc =
        i.id === 3
          ? R.ColliderDesc.cylinder(m.h / 2, m.w / 2)
          : i.id === 5
            ? R.ColliderDesc.roundCuboid(m.w / 2 - 0.02, m.h / 2 - 0.02, m.d / 2 - 0.02, 0.02)
            : i.id === 0
              ? R.ColliderDesc.roundCuboid(m.w / 2 - 0.042, m.h / 2 - 0.042, m.d / 2 - 0.042, 0.042)
              : R.ColliderDesc.cuboid(m.w / 2, m.h / 2, m.d / 2)
      this.world.createCollider(
        desc
          .setMass(m.mass)
          .setFriction(m.friction)
          .setRestitution(m.bounce)
          .setActiveEvents(R.ActiveEvents.CONTACT_FORCE_EVENTS)
          .setContactForceEventThreshold(0.4),
        body,
      )
      this.bodies.push(body)
    }
    this.world.step(this.queue)
  }
  move(p: Player, i: Input, weight: number, patrol = false, now = 0) {
    const c = this.characters.get(p.id)!
    p.yaw = i.yaw
    p.pitch = i.pitch
    p.ack = i.seq
    if (i.crouch !== p.crouch) {
      if (
        i.crouch ||
        !this.world.intersectionWithShape(
          { x: p.x, y: 0.907, z: p.z },
          rotation(0),
          shape(false),
          R.QueryFilterFlags.EXCLUDE_SENSORS | R.QueryFilterFlags.EXCLUDE_DYNAMIC,
        )
      ) {
        p.crouch = i.crouch
        c.setShape(shape(p.crouch))
        c.setTranslation({ x: p.x, y: half(p.crouch) + p.y, z: p.z })
      }
    }
    Object.assign(p, velocity(p, i, weight, dt, now))
    // Idle capsules stay grounded on the two fixed, level floors. Moving hinges check clearance independently.
    if (!i.forward && !i.right && Math.abs(p.vx) + Math.abs(p.vz) < 0.001 && p.y < 0.012) {
      p.vx = 0
      p.vz = 0
      return 0
    }
    const travel = limitTravel(p, this.players, p.vx * dt, p.vz * dt)
    const desired = { ...travel, y: -0.036 }
    this.controller.computeColliderMovement(
      c,
      desired,
      R.QueryFilterFlags.EXCLUDE_DYNAMIC | R.QueryFilterFlags.EXCLUDE_SENSORS,
    )
    const m = this.controller.computedMovement()
    const step = limitTravel(p, this.players, m.x, patrol ? clamp(p.z + m.z, 0.46, 2.68) - p.z : m.z, false)
    p.x += step.x
    p.z += step.z
    // Carry only resolved velocity into the next frame. Stored pressure
    // against a wall used to delay reversing or changing direction.
    p.vx = step.x / dt
    p.vz = step.z / dt
    p.y = clamp(p.y + m.y, 0, 0.11)
    c.setTranslation({ x: p.x, y: half(p.crouch) + p.y, z: p.z })
    return Math.hypot(step.x, step.z)
  }
  swing(i: number, open: number, players: Player[]) {
    const b = hinge(i, open),
      old = this.doors[i]
    const prev = hinge(i, this.angles[i])
    // Permit movement away from a player already touching the leaf.
    let blocked = false
    for (const p of players) {
      if (!p.online || p.caught || p.escaped) continue
      const gap = horizontalDistance(p, b)
      if (gap < 0.315 && gap < horizontalDistance(p, prev) - 1e-6) {
        p.blockingDoor = i
        blocked = true
      }
    }
    if (blocked) return false
    this.angles[i] = open
    old.setTranslation(b)
    old.setRotation(rotation(b.a))
    return true
  }
  take(i: Item, p: Player) {
    this.bodies[i.id].setEnabled(false)
    this.dropped.delete(i.id)
    i.state = 'HELD'
    i.spot = ''
    i.owner = p.id
  }
  drop(i: Item, p: Player, loud: boolean, time: number) {
    const body = this.bodies[i.id],
      collider = body.collider(0)
    const from = eye(p),
      dir = look(p),
      q = rotation(p.yaw)
    let pos: Point | undefined
    const filter = R.QueryFilterFlags.EXCLUDE_SENSORS
    const aim = { ...dir, y: clamp(dir.y, -0.65, 0) - 0.18 }
    const wall = this.world.castShape(
      from,
      q,
      aim,
      collider.shape,
      0.025,
      0.78,
      true,
      filter,
      undefined,
      collider,
    )
    for (let t = Math.min(0.74, wall?.time_of_impact ?? 0.74); t >= 0; t -= 0.08) {
      const test = advance(from, aim, t)
      if (!this.world.intersectionWithShape(test, q, collider.shape, filter, undefined, collider)) {
        pos = test
        break
      }
    }
    if (!pos) return false
    const speed = loud ? 2.55 : 0.48
    body.setEnabled(true)
    body.setTranslation(pos, true)
    body.setRotation(q, true)
    body.setLinvel(
      { x: p.vx * 0.65 + dir.x * speed, y: loud ? -3.5 : -0.35, z: p.vz * 0.65 + dir.z * speed },
      true,
    )
    const spin = i.id === 2 ? 0.28 : i.id === 3 || i.id === 5 ? 2.5 : 1.1
    body.setAngvel({ x: spin + p.vz * 0.32, y: -0.65 * spin, z: (loud ? 4 : 1) * spin - p.vx * 0.32 }, true)
    this.dropped.set(i.id, { loud, at: time })
    Object.assign(i, pos, { state: 'EXPOSED', owner: '', spot: '' })
    return true
  }
  recover(i: Item) {
    const body = this.bodies[i.id],
      m = items[i.id]
    for (const [x, y, z] of [...pads, [0, 0, -3.2], [-1.5, 0, -1.5], [1.5, 0, -1.5]]) {
      const point = { x, y: y + m.h / 2 + 0.015, z }
      if (
        this.world.intersectionWithShape(
          point,
          rotation(0),
          body.collider(0).shape,
          R.QueryFilterFlags.EXCLUDE_SENSORS,
          undefined,
          body.collider(0),
        )
      )
        continue
      body.setEnabled(true)
      body.setTranslation(point, true)
      body.setRotation(rotation(0), true)
      body.setLinvel({ x: 0, y: 0, z: 0 }, true)
      body.setAngvel({ x: 0, y: 0, z: 0 }, true)
      Object.assign(i, point, { state: 'EXPOSED', owner: '', spot: '' })
      this.dropped.delete(i.id)
      break
    }
  }
  step(inventory: Item[], time: number, impact: (i: Item, volume: number) => void) {
    this.world.step(this.queue)
    // A bottle starts out on a random prop pad. Only a released bottle can break.
    let broken: Item | undefined
    this.queue.drainContactForceEvents((event) => {
      for (const [id, drop] of this.dropped) {
        const body = this.bodies[id],
          h = body.collider(0).handle
        if (h !== event.collider1() && h !== event.collider2()) continue
        const surface =
          this.surfaces.get(h === event.collider1() ? event.collider2() : event.collider1()) || ''
        const m = items[id],
          impulse = event.totalForceMagnitude() * dt
        if (impulse < 0.33 * m.mass) continue
        const soft = /Bed|Blanket|Pillow/.test(surface)
        const amount = drop.loud ? clamp(35 + impulse * 4, 35, 50) : clamp(5 + Math.sqrt(impulse) * 13, 5, 35)
        this.dropped.delete(id)
        if (m.node === 'amber_bottle') {
          broken = inventory[id]
          continue
        }
        impact(inventory[id], amount * (soft ? 0.34 : 1))
      }
    })
    for (const i of inventory) {
      if (i.state !== 'EXPOSED' || i.brokenAt !== undefined) continue
      const b = this.bodies[i.id],
        pos = b.translation(),
        q = b.rotation()
      i.x = pos.x
      i.y = pos.y
      i.z = pos.z
      i.rot = [q.x, q.y, q.z, q.w]
      if (
        !Number.isFinite(i.y) ||
        i.y < -0.08 ||
        i.y > 3.4 ||
        Math.abs(i.x) > 7.4 ||
        i.z > 9.52 ||
        i.z < -7.2 ||
        (b.isSleeping() &&
          ((Math.abs(i.x) > 2.72 && i.z < -1.62 && i.z > -3.99 && i.y < 0.38) ||
            wing.some(
              (r) =>
                (Math.abs(i.x - r.bed) < 0.68 && Math.abs(i.z - 5.85) < 1.2 && i.y < 0.38) ||
                Math.hypot(i.x - r.bin, i.z - 7.57) < 0.18,
            ) ||
            (i.z > 8.3 && i.y < 0.6) ||
            (i.z < -6.4 && i.y < 0.58) ||
            Math.hypot(i.x - 1.64, i.z + 5.843) < 0.18))
      ) {
        this.recover(i)
      }
      if (i === broken) {
        // Settle on the actual supporting surface, even for an edge or wall strike.
        // Disable the rigid body after Rapier finishes draining its event queue.
        let surface = 0
        for (const box of fixed) {
          const top = box.y + box.h / 2
          if (top <= surface || top > i.y + 0.018) continue
          const q = local(i, box)
          if (Math.abs(q.x) <= box.w / 2 && Math.abs(q.z) <= box.d / 2) surface = top
        }
        b.setEnabled(false)
        i.brokenAt = time
        i.y = surface + 0.028
        impact(i, 44)
      }
      if (time - (this.dropped.get(i.id)?.at ?? time) > 4000) this.dropped.delete(i.id)
    }
  }
  dispose() {
    this.queue.free()
    this.world.free()
    this.bodies = []
    this.characters.clear()
    this.surfaces.clear()
    this.doors = []
    this.dropped.clear()
  }
}

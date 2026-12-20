import * as T from 'three'
import { bindHead, skinLighting } from './Likeness'
import type { Player } from '../../../../shared/game'

export class Portrait {
  head: T.Object3D
  morphs: T.Mesh[]
  materials = new Set<T.Material>()
  blink = { value: 0 }
  gaze = { value: new T.Vector2() }
  wet = { value: 0 }
  spring = { value: 0 }
  speed = 0
  next = 0
  start = -1
  double = false
  turn = 0
  private fixation = new T.Vector2()
  private glanceAt = 0
  private breath = Math.random() * Math.PI * 2
  setDistance: (metres: number) => void
  private strain = 0
  private view = new T.Vector3()
  // Transform the viewer into head space after the neck has been posed.
  // Never change the aim used for reports, catching or walking.
  private attend(point?: T.Vector3) {
    if (!point) this.view.set(0, 0, 0)
    else this.head.worldToLocal(this.view.copy(point))
  }
  constructor(p: Player, root: T.Object3D, far: boolean) {
    const rig = bindHead(root, p.warden ? 2 : p.skin % 2, far, this)
    this.head = rig.head
    this.setDistance = rig.setDistance
    this.morphs = rig.morphs
    for (const mat of rig.materials) this.materials.add(mat)
    root.traverse((o) => {
      if (!(o instanceof T.SkinnedMesh)) return
      const base = o.material as T.MeshStandardMaterial
      const name = base.name
      if (!/^(skin|khaki|denim|cloth|brass)$/.test(name)) return
      const m = base.clone()
      this.materials.add(m)
      o.material = m
      if (name === 'cloth')
        m.color.multiply(
          new T.Color([0xffffff, 0xc9dfed, 0xa8cad7, 0xd3b197, 0xc2d1a2, 0xe2ae96][p.skin] ?? 0xffffff),
        )
      if (name === 'skin') {
        m.color.multiply(new T.Color(0xe8c7ac))
        m.normalScale.multiplyScalar(0.55)
        m.roughness = 0.87
        m.envMapIntensity = 0.34
      }
      const fabric = /^(cloth|denim|khaki)$/.test(name)
      if (fabric) {
        m.roughness = 1
        m.envMapIntensity = 0.29
        m.color.multiply(new T.Color(name === 'khaki' ? 0xeab38c : name === 'denim' ? 0xb9acaa : 0xd2b59b))
      }
      m.customProgramCacheKey = () => 'costume-' + name + p.warden
      m.onBeforeCompile = (shader) => {
        shader.uniforms.uSway = this.spring
        shader.vertexShader =
          'uniform float uSway; varying vec3 rest;\n' +
          shader.vertexShader.replace(
            '#include <begin_vertex>',
            `#include <begin_vertex>
          rest=position;
          ${
            name === 'brass' && p.warden
              ? 'if(position.x<-.105 && position.z<1.02 && position.z>.85) transformed.xy+=vec2(.32,.58)*uSway*(1.011-position.z);'
              : ''
          }
          ${fabric ? 'transformed.y+=uSway*.003*(1.-smoothstep(.93,1.18,position.z));' : ''}
        `,
          )
        shader.fragmentShader = 'varying vec3 rest;\n' + shader.fragmentShader
        if (name === 'skin') {
          shader.fragmentShader = shader.fragmentShader.replace(
            '#include <opaque_fragment>',
            `
            float neck = smoothstep(1.34,1.49,rest.z)*(1.-smoothstep(.08,.15,abs(rest.x)));
            reflectedLight.directDiffuse *= mix(vec3(1.),vec3(.76,.94,1.08),neck);
            ${skinLighting}
            outgoingLight += bounce+.065*shine/(1.+shine*1.8);
            float jaw = smoothstep(1.38,1.59,rest.z)*(1.-smoothstep(.06,.15,abs(rest.x)));
            outgoingLight *= mix(vec3(1.),vec3(.83,.98,1.04),jaw);
            #include <opaque_fragment>
          `,
          )
        }
        if (fabric) {
          shader.fragmentShader = shader.fragmentShader.replace(
            '#include <normal_fragment_maps>',
            `#include <normal_fragment_maps>
            // Cloth creases hang from the shoulder and gather at the belt and cuffs.
            float across = abs(rest.x);
            float fold = rest.z - .39*across + .027*sin(19.*rest.x+12.*rest.z) + .17*rest.y;
            float tension = .12+.39*smoothstep(.18,.29,across)
              +.48*(1.-smoothstep(.015,.17,abs(rest.z-1.08)));
            float crease = (sin(58.*fold)+.31*cos(127.*fold-.8*sin(23.*across)))*tension;
            vec2 twill = vec2(rest.x+.51*rest.y,rest.z+.39*rest.y)*2380.;
            float thread = sin(twill.x+.33*twill.y)*cos(twill.y);
            float weave = thread*(1.-smoothstep(1.,3.1,length(fwidth(twill))));
            diffuseColor.rgb *= .975+.059*crease+.093*weave;
            `,
          )
          shader.fragmentShader = shader.fragmentShader.replace(
            '#include <opaque_fragment>',
            `
            float seam = smoothstep(.94,1.3,rest.z)*(1.-smoothstep(.065,.155,length(rest.xy)));
            float velvet = pow(1.-abs(dot(normal,normalize(vViewPosition))),3.);
            // Roll off near-field flashlight highlights without clipping the fabric colour.
            vec3 cloth=outgoingLight+.27*velvet*reflectedLight.directDiffuse;
            float peak=max(cloth.r,max(cloth.g,cloth.b));
            outgoingLight=cloth*(1.-.46*seam)/(1.+.49*max(0.,peak-.47));
            #include <opaque_fragment>
          `,
          )
        }
      }
    })
  }
  update(t: number, dt: number, p: Player, alarm: number, viewer?: T.Vector3) {
    this.attend(viewer)
    if (!this.next) this.next = t + 1.4 + Math.random() * 2.7
    if (t >= this.next) {
      this.start = t
      this.double = !this.double && Math.random() < 0.12
      this.next = t + (this.double ? 0.29 : (2.5 + Math.random() * 3.7) * (1 - 0.48 * alarm))
    }
    const age = t - this.start
    this.blink.value = Math.max(0, Math.min(1, age / 0.064, (0.187 - age) / 0.109))
    if (t >= this.glanceAt) {
      this.glanceAt = t + 0.49 + Math.random() * (1.85 - 0.78 * alarm)
      this.fixation.set((Math.random() - 0.5) * 1.2, (Math.random() - 0.5) * 0.56)
    }
    const v = this.view
    const focus =
      v.z > 0.12
        ? (1 - T.MathUtils.smoothstep(Math.abs(v.x) / v.z, 0.26, 0.63)) *
          (1 - T.MathUtils.smoothstep(v.z, 1.3, 3.45))
        : 0
    const x = T.MathUtils.lerp(
      this.fixation.x,
      T.MathUtils.clamp((v.x / Math.max(0.12, v.z)) * 8, -2.35, 2.35),
      focus,
    )
    const y = T.MathUtils.lerp(
      this.fixation.y + p.pitch * 1.3,
      T.MathUtils.clamp((v.y / Math.max(0.12, v.z)) * 8, -1.55, 1.55),
      focus,
    )
    this.gaze.value.x = T.MathUtils.damp(this.gaze.value.x, x, 24, dt)
    this.gaze.value.y = T.MathUtils.damp(this.gaze.value.y, y, 24, dt)
    this.strain = T.MathUtils.damp(this.strain, Math.max(alarm, 1 - p.stamina / 100), 4, dt)
    this.breath += dt * (1.84 + this.strain * 2.05)

    this.wet.value = T.MathUtils.damp(this.wet.value, Math.max(alarm, 1 - p.stamina / 100), 0.63, dt)
    const turn = T.MathUtils.clamp(Math.sin(p.yaw - this.turn) / Math.max(dt, 0.01), -4, 4)
    this.turn = p.yaw
    const target =
      0.16 * turn + 0.09 * Math.min(4, Math.hypot(p.vx, p.vz)) * Math.sin((p.gait ?? 0) * Math.PI * 4)
    this.speed += (target - this.spring.value) * 100 * dt
    this.speed *= Math.exp(-9 * dt)
    this.spring.value = T.MathUtils.clamp(this.spring.value + this.speed * dt, -1, 1)
    for (const f of this.morphs) {
      if (!f.morphTargetDictionary || !f.morphTargetInfluences) continue
      const values = {
        Blink: this.blink.value,
        Alarm: p.warden ? 0 : p.caught ? 0.94 : 0.31 * alarm,
        Scowl: p.warden ? 0.02 + alarm * 0.14 : p.crouch ? 0.23 : 0,
        JawOpen: p.warden ? 0.03 : 0.05 + this.strain * (0.18 + 0.1 * Math.sin(this.breath)),
      }
      for (const [key, value] of Object.entries(values)) {
        const i = f.morphTargetDictionary[key]
        if (i !== undefined) f.morphTargetInfluences[i] = value
      }
    }
  }
  dispose() {
    for (const m of this.materials) m.dispose()
  }
}

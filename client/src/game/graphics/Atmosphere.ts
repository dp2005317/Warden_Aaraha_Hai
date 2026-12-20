import * as T from 'three'

// Glare is local to the emitter and depth tested against the door and actors.
export function glare(radius: number, strength: number) {
  return new T.Mesh(
    new T.PlaneGeometry(radius * 2, radius * 2),
    new T.ShaderMaterial({
      uniforms: { strength: { value: strength } },
      transparent: true,
      depthWrite: false,
      blending: T.AdditiveBlending,
      vertexShader: `
        varying vec2 lens;
        void main() {
          lens=uv*2.-1.;
          vec4 center=modelViewMatrix*vec4(0.,0.,0.,1.);
          gl_Position=projectionMatrix*(center+vec4(position.xy,0.,0.));
        }`,
      fragmentShader: `
        uniform float strength;
        varying vec2 lens;
        void main(){
          float r=length(lens);
          float halo=exp(-r*r*8.)*.23+exp(-r*10.)*.99;
          float core=exp(-r*r*67.);
          gl_FragColor=vec4(vec3(1.,.53,.19)+core*vec3(.0,.3,.52),
            strength*(halo+core)*(1.-smoothstep(.68,1.,r)));
        }`,
    }),
  )
}

// Linear light, with a broad spill, reflector rings and an off-axis hot spot.
export function reflector(phone: boolean) {
  const n = 128,
    data = new Uint8Array(n * n * 4)
  for (let i = 0; i < n * n; i++) {
    const x = ((i % n) + 0.5) / 64 - 1,
      y = (Math.floor(i / n) + 0.5) / 64 - 1
    const r = Math.hypot(x + 0.022, y - 0.015),
      a = Math.atan2(y, x)
    const ring = Math.sin(r * 47 + Math.sin(a * 5) * 0.7) * Math.exp(-((r - 0.48) ** 2) * 22)
    const power = phone
      ? 0.56 + 0.44 * Math.exp(-4 * r * r)
      : 0.26 + 0.72 * Math.exp(-9 * r * r) + 0.047 * ring + 0.11 * Math.exp(-90 * (r - 0.53) ** 2)
    data.fill(Math.round(power * 255), i * 4, i * 4 + 3)
    data[i * 4 + 3] = 255
  }
  const map = new T.DataTexture(data, n, n)
  map.magFilter = map.minFilter = T.LinearFilter
  map.needsUpdate = true
  return map
}

export function rain(count: number) {
  const vertices = []
  for (let i = 0; i < count; i++) {
    const x = Math.random() * 5 - 2.5,
      z = -7.42 - Math.random() * 3.5,
      y = Math.random() * 5
    vertices.push(x, y, z, x + 0.016, y, z)
  }
  const geometry = new T.BufferGeometry()
  geometry.setAttribute('position', new T.Float32BufferAttribute(vertices, 3))
  const time = { value: 0 }
  const mat = new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: T.AdditiveBlending,
    uniforms: { time },
    vertexShader: `uniform float time;
    varying float alpha;
    void main(){
      vec3 p=position;
      float tail=float(gl_VertexID % 2);
      p.y=mod(p.y-time*(5.4+fract(p.z*7.1)*2.),5.)-.5+tail*.105;
      p.x+=p.y*.12;
      alpha=(1.-tail)*(.2+.6*fract(p.z*28.));
      gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
    }`,
    fragmentShader: `varying float alpha;void main(){gl_FragColor=vec4(.22,.47,.65,alpha*.36);}`,
  })
  const mesh = new T.LineSegments(geometry, mat)
  return {
    mesh,
    time,
    dispose() {
      geometry.dispose()
      mat.dispose()
    },
  }
}

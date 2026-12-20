import * as T from 'three'

// The two strongest rolls in rain.mp3 arrive at 22 and 28 seconds.
// A distant sheet of lightning precedes each roll. Smooth, single pulses.
export function skyLight(seconds: number) {
  const pulse = (start: number) => {
    const t = seconds - start
    return T.MathUtils.smoothstep(t, 0, 0.22) * (1 - T.MathUtils.smoothstep(t, 0.22, 1.62))
  }
  return 0.48 * pulse(19.1) + pulse(25.6)
}

// The rain runs down the far side of the grille. Coordinates in metres keep
// individual beads stationary on the pane while the viewer moves around.
export function windowRain() {
  const uniforms = { time: { value: 0 }, sky: { value: 0 } }
  const pane = new T.Mesh(
    new T.PlaneGeometry(3.37, 1.81),
    new T.ShaderMaterial({
      uniforms,
      transparent: true,
      depthWrite: false,
      blending: T.AdditiveBlending,
      vertexShader: `
      varying vec2 metres;
      void main(){
        metres=position.xy;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }`,
      fragmentShader: `
      varying vec2 metres;
      uniform float time,sky;
      float hash(vec2 p){
        vec3 q=fract(p.xyx*vec3(.1031,.1030,.0973));
        q+=dot(q,q.yzx+33.33);
        return fract((q.x+q.y)*q.z);
      }
      void main(){
        vec2 p=metres;
        float edge=smoothstep(.44,.92,abs(p.y))+.55*smoothstep(1.1,1.68,abs(p.x));
        float px=max(.0003,length(fwidth(p)));
        vec2 cell=p*vec2(34.,37.);
        float n=hash(floor(cell));
        vec2 local=fract(cell)-.5+.58*(fract(n*vec2(4.18,9.7))-.5);
        float bead=(1.-smoothstep(.05,.14+px*12.,length(local)))*step(.55,n);
        bead*=.3+.7*smoothstep(-.04,.07,local.y);
        float lane=floor(p.x*10.);
        float seed=hash(vec2(lane,4.));
        float head=1.12-2.3*fract(seed+time*(.041+.068*fract(seed*11.)));
        float y=p.y-head;
        float x=abs(fract(p.x*10.)-.24-.54*seed+.044*sin(34.*p.y+lane)+.015*sin(p.y*92.))*.1;
        float glide=(1.-smoothstep(.0006,.002+px,x))*smoothstep(-.008,.003,y)*(1.-smoothstep(.02,.48,y));
        float drop=1.-smoothstep(.001,.004+px,length(vec2(x,y*.51)));
        float limit=1.-smoothstep(.003,.021,px);
        float wet=limit*(.18*bead+.22*glide+.5*drop);
        vec3 color=vec3(.38,.65,.87)*(.024+.045*edge+wet)*(.65+.85*sky);
        color+=vec3(1.,.54,.24)*exp(-3.8*length(p-vec2(-.67,-.77)))*wet;
        gl_FragColor=vec4(color,1.);
      }`,
    }),
  )
  pane.position.set(0, 1.895, -7.29)
  return {
    pane,
    uniforms,
    dispose() {
      pane.geometry.dispose()
      pane.material.dispose()
    },
  }
}

// One point draw. Scatter light only between the selected lamp and its first
// obstacle, so a closed door cuts off the shaft as well as its dust.
export function roomDust(count: number) {
  const geometry = new T.BufferGeometry()
  const data = new Float32Array(count * 3)
  for (let i = 0; i < count; i++) {
    const hall = i % 3 === 0
    data[3 * i] = (Math.random() - 0.5) * (hall ? 14.6 : 8.2)
    data[3 * i + 1] = 0.14 + Math.random() * 2.96
    data[3 * i + 2] = hall ? 0.31 + Math.random() * 2.5 : -0.11 - Math.random() * 6.89
  }
  geometry.setAttribute('position', new T.BufferAttribute(data, 3))
  const uniforms = {
    time: { value: 0 },
    source: { value: new T.Vector3() },
    axis: { value: new T.Vector3() },
    lengthM: { value: 0 },
    tint: { value: new T.Color() },
    scale: { value: 1 },
  }
  const mesh = new T.Points(
    geometry,
    new T.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: T.AdditiveBlending,
      uniforms,
      vertexShader: `
      uniform vec3 source,axis,tint;
      uniform float time,lengthM,scale;
      varying vec3 scatter;
      void main(){
        float seed=fract(float(gl_VertexID)*.618034);
        float a=time*(.36+seed*.43)+seed*431.;
        vec3 p=position+.083*vec3(sin(a),1.4*cos(a*.52),cos(a*1.41));
        vec3 v=p-source;
        float d=dot(v,axis);
        float cone=(1.-smoothstep(.04,.35,length(v-axis*d)/max(.01,d)))*
          smoothstep(.06,.43,d)*(1.-smoothstep(lengthM-.13,lengthM,d));
        float bulb=max(0.,1.-distance(p,vec3(-.65,1.22,-6.4))*.7);
        vec4 mv=modelViewMatrix*vec4(p,1.);
        float depth=-mv.z;
        float fade=smoothstep(.18,.82,depth)*(1.-smoothstep(4.,8.,depth));
        scatter=(vec3(1.,.79,.54)*(.018+bulb*.25)+.48*tint*cone)*fade*(.45+.55*seed);
        gl_Position=projectionMatrix*mv;
        gl_PointSize=clamp(scale*(.002+.002*seed)/max(.18,depth),1.,4.);
      }`,
      fragmentShader: `
      varying vec3 scatter;
      void main(){
        float r=length(gl_PointCoord-.5);
        gl_FragColor=vec4(scatter,1.-smoothstep(.03,.5,r));
      }`,
    }),
  )
  mesh.onBeforeRender = (gl) => {
    uniforms.scale.value = gl.domElement.height
  }
  return {
    mesh,
    uniforms,
    dispose() {
      geometry.dispose()
      mesh.material.dispose()
    },
  }
}

// Depth-tested layers share the courtyard projection used on the floor.
// The desk, curtains and actors occlude the layers behind them naturally.
export function moonbeams(layers: number) {
  const intensity = { value: 0 }
  const geometry = new T.PlaneGeometry(3.7, 2.05)
  const material = new T.ShaderMaterial({
    uniforms: { intensity },
    transparent: true,
    depthWrite: false,
    forceSinglePass: true,
    side: T.DoubleSide,
    blending: T.AdditiveBlending,
    vertexShader: `
      varying vec3 pane;
      varying float fade;
      void main() {
        vec4 world = modelMatrix * instanceMatrix * vec4(position, 1.);
        float d = world.z + 7.29;
        pane = vec3(position.xy, d);
        vec3 v = cameraPosition - world.xyz;
        fade = smoothstep(.32,1.25,abs(v.z)) * smoothstep(.03,.42,abs(normalize(v).z));
        gl_Position = projectionMatrix * viewMatrix * world;
      }`,
    fragmentShader: `
      varying vec3 pane;
      varying float fade;
      uniform float intensity;
      void main() {
        float dist = pane.z;
        float haze = smoothstep(.0,.48,dist) * (1.-smoothstep(.5,4.7,dist));
        vec2 taper = 1.-smoothstep(vec2(1.15,.51),vec2(1.82,1.),abs(pane.xy));
        float x = pane.x/.76;
        float opening = smoothstep(.02,.085+.05*dist,abs(fract(x+.5)-.5));
        float shafts = (.14+.86*opening)*(.66+.34*cos(4.8*pane.x+.43));
        float above = smoothstep(.0,.8,pane.y+1.89-.47*dist);
        gl_FragColor=vec4(.33,.63,1.,intensity*fade*taper.x*taper.y*haze*shafts*above);
      }`,
  })
  const mesh = new T.InstancedMesh(geometry, material, layers)
  for (let i = 0; i < layers; i++) {
    const d = 0.2 + (4.45 * (i + 0.5)) / layers
    mesh.setMatrixAt(i, new T.Matrix4().makeTranslation(-0.34 * d, 1.89 - 0.47 * d, -7.29 + d))
  }
  return {
    mesh,
    update(sky: number, adaptation: number) {
      intensity.value = ((0.092 + sky * 0.19) * (1 - 0.68 * adaptation)) / layers
    },
    dispose() {
      mesh.dispose()
      geometry.dispose()
      material.dispose()
    },
  }
}

import { useEffect, useRef, useState } from 'react'
import { Canvas, useFrame, useThree } from '@react-three/fiber'
import { useTexture } from '@react-three/drei'
import { useMemo } from 'react'
import * as T from 'three'
import { preload } from '../game/assets'
import gsap from 'gsap'
import { invite, navigate, set, useSession, type Screen } from '../stores/session'
import { useSettings } from '../stores/settings'
import { unlock } from '../game/audio'

// Keep this mounted across a last-player catch and the immediate room teardown.
export function CaptureFilm({ escape }: { escape: boolean }) {
  const video = useRef<HTMLVideoElement>(null)
  const [compact] = useState(() => matchMedia('(pointer: coarse)').matches || innerWidth < 900)
  const [uhd] = useState(() => window.innerWidth * window.devicePixelRatio >= 2560)
  useEffect(() => {
    const poster = new Image()
    poster.src = escape ? '/videos/escape.jpg' : '/art/caught.webp'
  }, [])
  const finish = () => {
    if (useSession.getState().capture === (escape ? 'escaping' : 'playing')) set({ capture: 'seen' })
  }
  useEffect(() => {
    const v = video.current!
    if (document.pointerLockElement) document.exitPointerLock()
    const settings = useSettings.getState()
    v.volume = (settings.volume * settings.effects) / 10000
    v.play().catch(() => {
      if (!v.isConnected) return
      v.muted = true
      v.play().catch(finish)
    })
    const skip = (event: KeyboardEvent) => {
      if (!['Escape', 'Space', 'Enter'].includes(event.code)) return
      event.preventDefault()
      event.stopImmediatePropagation()
      finish()
    }
    window.addEventListener('keydown', skip, true)
    const timeout = setTimeout(finish, escape ? 13000 : 5500)
    return () => {
      v.pause()
      clearTimeout(timeout)
      window.removeEventListener('keydown', skip, true)
    }
  }, [])
  return (
    <div className={escape ? 'capture-film escape-film' : 'capture-film'}>
      <video
        ref={video}
        aria-label={escape ? 'Hostelers escape' : 'Caught by the Warden'}
        playsInline
        onEnded={finish}
        onError={finish}
      >
        {escape && compact && <source src="/videos/escape-mobile.mp4" type="video/mp4" />}
        {!escape && uhd && (
          <source src="/videos/caught-4k.mp4" type='video/mp4; codecs="avc1.640033, mp4a.40.2"' />
        )}
        <source src={escape ? '/videos/escape.mp4' : '/videos/caught.mp4'} type="video/mp4" />
      </video>
      <button onClick={finish}>Skip</button>
    </div>
  )
}
export function Film({ outro = false }: { outro?: boolean }) {
  const label = outro ? 'outro' : 'intro'
  const ref = useRef<HTMLVideoElement>(null)
  const [quiet, setQuiet] = useState(true),
    [blocked, setBlocked] = useState(false)
  const skip = () => navigate(!outro && invite ? 'join' : 'menu')
  function listen() {
    const v = ref.current
    if (!v) return
    v.muted = false
    v.volume = useSettings.getState().volume / 100
    v.play()
      .then(() => {
        setQuiet(false)
        setBlocked(false)
      })
      .catch(() => setBlocked(true))
  }
  useEffect(() => {
    const v = ref.current!
    v.volume = useSettings.getState().volume / 100
    v.muted = false
    v.play()
      .then(() => setQuiet(false))
      .catch(() => {
        if (!v.isConnected) return
        v.muted = true
        v.play().catch(() => setBlocked(true))
      })
    const key = (e: KeyboardEvent) => {
      if (['Escape', 'Enter', 'Space'].includes(e.code)) {
        e.preventDefault()
        skip()
      } else if (e.code === 'KeyM') listen()
    }
    window.addEventListener('keydown', key)
    return () => {
      v.pause()
      window.removeEventListener('keydown', key)
    }
  }, [])
  return (
    <div className="intro absolute inset-0 bg-black">
      <video
        playsInline
        ref={ref}
        className="w-full h-full object-contain"
        onEnded={skip}
        onError={skip}
        src={outro ? '/videos/outro.mp4' : '/videos/intro.mp4'}
        onClick={listen}
      />
      <div className="cinema flex gap-6 items-center">
        <button
          onClick={() => {
            if (quiet) listen()
            else {
              ref.current!.muted = true
              setQuiet(true)
            }
          }}
        >
          {blocked ? 'Play ' + label : quiet ? 'Enable sound' : 'Mute'}
        </button>
        <button onClick={skip}>
          Skip {label} <kbd>Esc</kbd>
        </button>
      </div>
    </div>
  )
}
const commands: [string, Screen][] = [
  ['Create room', 'create'],
  ['Join room', 'join'],
  ['Practice', 'practice'],
  ['How to play', 'guide'],
  ['Settings', 'settings'],
  ['Exit', 'exit'],
]
const rows = [0.486, 0.559, 0.624, 0.69, 0.756, 0.851]
// Project the supplied artwork, using its own brush stroke and type for each active option.
const fragment = `
uniform float selected;
uniform sampler2D art;
varying vec2 v;
float noise(vec2 p){return fract(sin(dot(p,vec2(23.14,57.08)))*4125.3);}
void main(){
 vec2 uv=v;
 vec3 col=texture2D(art,uv).rgb;
 float row=1.-uv.y;
 if(uv.x<.363&&row>.447&&row<.9){
  float type=smoothstep(.14,.67,col.g);
  float y=row-selected;
  vec3 stroke=texture2D(art,vec2(uv.x,.514-y)).rgb;
  float alpha=smoothstep(.02,.115,stroke.r-stroke.g)*(1.-smoothstep(.027,.037,abs(y)));
  float fiber=noise(floor(uv*vec2(970.,680.)));
  if(row<.526){
   if(uv.x<.087||uv.x>.259)type=0.;
   vec3 base=texture2D(art,vec2(uv.x,.557+(.447-row)*.24)).rgb;
   float soft=smoothstep(.0,.012,min(.526-row,row-.447))*(1.-smoothstep(.31,.363,uv.x));
   col=mix(col,mix(base+fiber*.012,vec3(.79,.68,.53),type),soft);
  }
  vec3 ink=mix(vec3(.18,.006,.008),vec3(.72,.022,.019),smoothstep(.05,.20,uv.x)*(.66+fiber*.34));
  col=mix(col,ink,alpha*(1.-type));
  col+=vec3(.18,.19,.17)*type*(1.-smoothstep(.021,.034,abs(y)));
  float dx=uv.x-.063;
  if(dx>0.&&dx<.008&&abs(y)<(.008-dx)*1.38)col=vec3(1.,.88,.7);
  if(abs(selected-.486)<.0001&&row<.526)col=texture2D(art,uv).rgb;
 }
 gl_FragColor=vec4(col,1.);
}`
function Art({ index }: { index: number }) {
  const gl = useThree((s) => s.gl)
  const tex = useTexture('/art/menu.png')
  const motion = useSettings((s) => s.motion)
  const mat = useRef<T.ShaderMaterial>(null!)
  const u = useMemo(() => {
    const art = tex.clone()
    art.colorSpace = T.NoColorSpace
    art.needsUpdate = true
    return {
      art: { value: art },
      selected: { value: rows[0] },
    }
  }, [tex])
  useEffect(() => () => u.art.value.dispose(), [u])
  useEffect(() => {
    const t = gsap.to(u.selected, { value: rows[index], duration: motion ? 0.14 : 0, ease: 'power2.out' })
    return () => {
      t.kill()
    }
  }, [index, u, motion])
  useEffect(() => {
    void preload(gl)
  }, [gl])
  const dust = useRef<T.Points>(null!)
  const specks = useMemo(
    () =>
      new Float32Array(
        Array.from({ length: 390 }, () => {
          const x = Math.random() * 0.86
          return [
            -0.01 - x,
            -0.44 - x * 0.77 + (Math.random() - 0.5) * (0.16 + x * 0.7),
            0.2 + Math.random() * 0.68,
          ]
        }).flat(),
      ),
    [],
  )
  useFrame(({ clock }) => {
    mat.current.uniforms.selected.value = u.selected.value
    if (!motion) return
    const time = clock.elapsedTime
    dust.current.position.set(0.015 * Math.sin(time * 0.38), 0.045 * Math.cos(time * 0.62), 0)
    dust.current.rotation.y = Math.sin(time * 0.17) * 0.08
  })
  return (
    <>
      <mesh renderOrder={900} frustumCulled={false}>
        <planeGeometry args={[2, 2]} />
        <shaderMaterial
          ref={mat}
          transparent
          depthTest={false}
          uniforms={u}
          depthWrite={false}
          vertexShader="varying vec2 v;void main(){v=uv;gl_Position=vec4(position.xy,0.,1.);}"
          fragmentShader={fragment}
        />
      </mesh>
      <points renderOrder={901} ref={dust} frustumCulled={false}>
        <bufferGeometry>
          <bufferAttribute attach="attributes-position" args={[specks, 3]} />
        </bufferGeometry>
        <shaderMaterial
          transparent
          depthWrite={false}
          blending={T.AdditiveBlending}
          vertexShader="varying float a;void main(){vec4 p=modelMatrix*vec4(position,1.);gl_Position=vec4(p.xy,-.2,1.);gl_PointSize=1.+p.z*2.;a=p.z;}"
          fragmentShader="varying float a;void main(){gl_FragColor=vec4(1.,.71,.4,.42*a*(1.-smoothstep(.06,.5,length(gl_PointCoord-.5))));}"
        />
      </points>
    </>
  )
}
export function Title() {
  const [index, choose] = useState(0),
    root = useRef<HTMLDivElement>(null)
  function select(i: number) {
    if (index !== i) {
      choose(i)
    }
  }
  function go(i: number) {
    unlock()
    navigate(commands[i][1])
  }
  useEffect(() => {
    gsap.fromTo(root.current, { opacity: 0 }, { opacity: 1, duration: 0.64 })
  }, [])
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.repeat) return
      if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
        e.preventDefault()
        select((index + (e.key === 'ArrowUp' ? 5 : 1)) % 6)
      }
      if (e.key === 'Enter' || e.code === 'Space') {
        e.preventDefault()
        go(index)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [index])
  return (
    <div className="title" ref={root}>
      <div className="plate">
        <Canvas
          gl={{ antialias: false, alpha: true }}
          dpr={matchMedia('(pointer: coarse)').matches ? 1 : [1, 1.6]}
        >
          <Art index={index} />
        </Canvas>
      </div>
      <div className="mobileLogo" />
      <nav aria-label="Main menu">
        {commands.map(([name], i) => (
          <button
            key={name}
            aria-label={name}
            className={index === i ? 'active' : ''}
            onMouseEnter={() => select(i)}
            onFocus={() => select(i)}
            onClick={() => go(i)}
            style={{ top: rows[i] * 100 + '%' }}
          >
            <span>{name}</span>
          </button>
        ))}
      </nav>
    </div>
  )
}

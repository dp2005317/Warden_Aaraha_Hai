import { Suspense, useEffect, useMemo } from 'react'
import { Canvas, useThree } from '@react-three/fiber'
import { OrbitControls, useGLTF } from '@react-three/drei'
import * as T from 'three'
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js'
import { items } from '../../../shared/scene'
import { useSettings } from '../stores/settings'

function Prop({ index }: { index: number }) {
  const model = useGLTF('/models/contraband/' + items[index].node + '.glb', false, true)
  const obj = useMemo(() => {
    const m = model.scene.clone()
    const box = new T.Box3().setFromObject(m)
    const scale = 2.25 / box.getSize(new T.Vector3()).length()
    m.position.copy(box.getCenter(new T.Vector3())).multiplyScalar(-scale)
    m.scale.setScalar(scale)
    return m
  }, [model])
  return <primitive object={obj} dispose={null} />
}
function Studio() {
  const { gl, scene } = useThree()
  useEffect(() => {
    const gen = new T.PMREMGenerator(gl),
      room = new RoomEnvironment(),
      map = gen.fromScene(room, 0.08)
    scene.environment = map.texture
    scene.environmentIntensity = 0.47
    gen.dispose()
    room.dispose()
    return () => {
      scene.environment = null
      map.dispose()
    }
  }, [gl, scene])
  return (
    <>
      <directionalLight position={[2, 3, 2]} color="#ffe2be" intensity={2.7} />
      <directionalLight position={[-3, 1, -2]} color="#fa1708" intensity={4.4} />
      <directionalLight position={[0, 2, -3]} color="#a5ceff" intensity={1.7} />
    </>
  )
}
export function Exhibit({ index }: { index: number }) {
  const motion = useSettings((s) => s.motion)
  return (
    <aside className="exhibit">
      <Canvas dpr={[1, 1.5]} camera={{ position: [1.34, 1.52, 3.45], fov: 42 }}>
        <Studio />
        <Suspense fallback={null}>
          <Prop index={index} />
        </Suspense>
        <OrbitControls
          autoRotate={motion}
          autoRotateSpeed={0.8}
          enablePan={false}
          minDistance={2.23}
          maxDistance={6}
        />
      </Canvas>
      <h3>{items[index].label}</h3>
      <div className="caption">Drag to rotate　/　Scroll to zoom</div>
    </aside>
  )
}

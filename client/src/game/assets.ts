import { prepareDetail } from './graphics/Detail'
import { KTX2Loader } from 'three/addons/loaders/KTX2Loader.js'
import { GLTFLoader, type GLTF } from 'three/addons/loaders/GLTFLoader.js'
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js'
import { WebGLRenderer, Mesh, Texture, TextureLoader, SRGBColorSpace } from 'three'
import { create } from 'zustand'
import { useSettings } from '../stores/settings'
const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder)
export const loading = create<{ progress: number; error: string }>(() => ({ progress: 0, error: '' }))
export const models: Record<string, GLTF> = {}
export let atlas: Texture
const portraitLoader = new TextureLoader()
let last = -1,
  task: Promise<void> | undefined
let basis: KTX2Loader | undefined
export function preload(renderer?: WebGLRenderer): Promise<void> {
  const level = useSettings.getState().textures
  if (task && level === last) return task
  if (task && loading.getState().progress < 100) return task.then(() => preload())
  if (!basis && level === 0) {
    // Direct invite links can bypass the menu canvas.
    const gl = renderer ?? new WebGLRenderer()
    basis = new KTX2Loader().setTranscoderPath('/basis/').setWorkerLimit(3).detectSupport(gl)
    loader.setKTX2Loader(basis)
    if (!renderer) {
      gl.dispose()
      gl.forceContextLoss()
    }
  }
  last = level
  loading.setState({ progress: 0, error: '' })
  const suffix = level ? '_lod' + level : ''
  const files = [
    'environment/complete_hostel',
    'characters/hosteler',
    'characters/saboteur',
    'characters/warden',
    'equipment/student_phone',
    'equipment/warden_torch',
    'equipment/hand',
    'equipment/pack',
    'equipment/footwear',
    'portraits/heads_far',
    ...(level < 2 ? ['portraits/heads'] : []),
  ]
  const parts = [...files, 'atlas'].map(() => 0)
  const update = () =>
    loading.setState({ progress: Math.floor((parts.reduce((a, b) => a + b, 0) / parts.length) * 100) })
  task = Promise.all([
    atlas ||
      portraitLoader.loadAsync('/models/portraits/atlas.jpg').then((map) => {
        map.colorSpace = SRGBColorSpace
        map.flipY = false
        map.anisotropy = 4
        atlas = map
      }),
    ...files.map(async (path, i) => {
      const key = path.split('/')[1]
      if (models[key]) {
        if (i > 3) {
          parts[i] = 1
          update()
          return
        }
        models[key].scene.traverse((o) => {
          if (o instanceof Mesh) {
            o.geometry.dispose()
            for (const m of [o.material].flat()) {
              for (const t of Object.values(m)) if (t instanceof Texture) t.dispose()
              m.dispose()
            }
          }
        })
      }
      const file = '/models/' + path + (i < 4 ? suffix : '') + '.glb'
      models[key] = await loader.loadAsync(file, (e) => {
        parts[i] = Math.min(0.92, e.loaded / (e.total || 30000000))
        update()
      })
      parts[i] = 1
      update()
    }),
  ])
    .then(async () => {
      await prepareDetail([models.hand.scene, models.pack.scene, models.footwear.scene])
      parts[files.length] = 1
      update()
      // The exporter reuses named maps in multiple GLBs. Only pool matching resolution and colour space.
      const pool = new Map<string, Texture>()
      for (const file of Object.values(models))
        file.scene.traverse((o) => {
          if (!(o instanceof Mesh)) return
          for (const m of [o.material].flat())
            for (const [key, t] of Object.entries(m)) {
              if (!(t instanceof Texture) || !t.name || !t.image) continue
              const code = [t.name, t.image.width, t.image.height, t.colorSpace, t.channel].join('/')
              const shared = pool.get(code)
              if (shared) m[key] = shared
              else pool.set(code, t)
            }
        })
    })
    .catch(() => {
      task = undefined
      loading.setState({ error: 'Could not load Room 207. Check your connection and retry.' })
    })
  return task
}

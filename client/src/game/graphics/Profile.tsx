import { addAfterEffect, useFrame, useThree } from '@react-three/fiber'
import { useEffect, useRef } from 'react'

// Opt-in local diagnostics. The GPU timer is unavailable on some WebGL implementations.
export function Profile() {
  const { gl } = useThree()
  const state = useRef({ at: 0, frame: 0, gpu: null as number | null, begin: () => {} })
  useEffect(() => {
    const a = state.current,
      ctx = gl.getContext() as WebGL2RenderingContext
    const ext = ctx.getExtension('EXT_disjoint_timer_query_webgl2')
    const previous = gl.info.autoReset
    gl.info.autoReset = false
    let query: WebGLQuery | null = null,
      pending = false
    a.begin = () => {
      if (!ext) return
      if (query && pending && ctx.getQueryParameter(query, ctx.QUERY_RESULT_AVAILABLE)) {
        if (!ctx.getParameter(ext.GPU_DISJOINT_EXT))
          a.gpu = ctx.getQueryParameter(query, ctx.QUERY_RESULT) / 1e6
        ctx.deleteQuery(query)
        query = null
      }
      if (!query) {
        query = ctx.createQuery()
        if (query) {
          ctx.beginQuery(ext.TIME_ELAPSED_EXT, query)
          pending = false
        }
      }
    }
    const off = addAfterEffect(() => {
      if (!a.at) return
      if (query && !pending) {
        ctx.endQuery(ext.TIME_ELAPSED_EXT)
        pending = true
      }
      const { calls, triangles } = gl.info.render
      gl.domElement.dataset.profile = JSON.stringify({
        cpu: performance.now() - a.at,
        gpu: a.gpu,
        frame: a.frame,
        calls,
        triangles,
        ...gl.info.memory,
        width: gl.domElement.width,
        height: gl.domElement.height,
      })
      a.at = 0
    })
    return () => {
      off()
      if (query) ctx.deleteQuery(query)
      gl.info.autoReset = previous
    }
  }, [gl])
  useFrame((_, dt) => {
    gl.info.reset()
    const a = state.current
    a.at = performance.now()
    a.frame = dt * 1000
    a.begin()
  }, -100)
  return null
}

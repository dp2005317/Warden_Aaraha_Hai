import { mobile } from './stores/settings'

type WebKitDocument = Document & {
  webkitFullscreenElement?: Element
  webkitExitFullscreen?: () => Promise<void> | void
}
const doc = document as WebKitDocument
const root = doc.documentElement as HTMLElement & { webkitRequestFullscreen?: () => Promise<void> | void }

export const installed = () =>
  matchMedia('(display-mode: standalone)').matches ||
  !!(navigator as Navigator & { standalone?: boolean }).standalone ||
  (matchMedia('(display-mode: fullscreen)').matches && !fullscreen())

export const fullscreen = () => !!(doc.fullscreenElement || doc.webkitFullscreenElement)

async function enter() {
  if (root.requestFullscreen && doc.fullscreenEnabled !== false) {
    await root.requestFullscreen({ navigationUI: 'hide' })
  } else if (root.webkitRequestFullscreen) {
    await root.webkitRequestFullscreen()
  } else {
    throw new Error('Fullscreen unavailable')
  }
}

// Touch activation is available on click, not on touch pointerdown. Request it
// on the stable document root so changing films and screens keeps the HUD.
let attempted = false
export function firstMobileTap(event: MouseEvent) {
  if (!mobile || attempted || installed() || fullscreen() || !(event.target instanceof Element)) return
  if (!event.target.closest('.intro, .title nav button, .page form .primary')) return
  attempted = true
  // A sandboxed webview can deny this. Keep the original tap and continue.
  void enter().catch(() => {})
}

export async function toggleFullscreen() {
  attempted = true
  if (!fullscreen()) return enter()
  if (doc.exitFullscreen) await doc.exitFullscreen()
  else await doc.webkitExitFullscreen?.()
}

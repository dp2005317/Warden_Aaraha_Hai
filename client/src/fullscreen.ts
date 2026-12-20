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

// Standard browsers block requestFullscreen without a user gesture, so attempt
// immediately only when activation is already present and otherwise enter on
// the first click/tap or non-Escape activation key across desktop and mobile.
let attempted = false
export function tryFullscreen() {
  if (attempted || installed() || fullscreen()) return
  if (navigator.userActivation && !navigator.userActivation.isActive) return
  attempted = true
  void enter().catch(() => {})
}

export function firstInteraction(event: Event) {
  if (attempted || installed() || fullscreen()) return
  if (event instanceof MouseEvent) {
    if (!(event.target instanceof Element)) return
    if (event.target.closest('button[data-fullscreen-toggle]')) return
    if (!event.target.closest('.intro, .title, .page, .world')) return
  } else if (event instanceof KeyboardEvent) {
    if (
      event.repeat ||
      [
        'Escape',
        'Tab',
        'ShiftLeft',
        'ShiftRight',
        'ControlLeft',
        'ControlRight',
        'AltLeft',
        'AltRight',
        'MetaLeft',
        'MetaRight',
      ].includes(event.code)
    )
      return
  } else {
    return
  }
  attempted = true
  // A sandboxed webview or browser policy can deny this. Keep the original action and continue.
  void enter().catch(() => {})
}

export async function toggleFullscreen() {
  attempted = true
  if (!fullscreen()) return enter()
  if (doc.exitFullscreen) await doc.exitFullscreen()
  else await doc.webkitExitFullscreen?.()
}

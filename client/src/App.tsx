import { lazy, Suspense, useEffect } from 'react'
import { useSession, set } from './stores/session'
import { CaptureFilm, Film, Title } from './screens/Title'
import { Entry, Guide, Lobby, Results, OptionsPage, Exit } from './screens/Pages'
import { Hud } from './game/Hud'
import { firstInteraction, tryFullscreen } from './fullscreen'
import { unlock } from './game/audio'
const World = lazy(() => import('./game/World'))
export default function App() {
  const { screen, issue, capture } = useSession()
  useEffect(() => {
    tryFullscreen()
    function unlockAudio() {
      if (useSession.getState().screen !== 'intro') unlock()
    }
    function gesture(event: KeyboardEvent) {
      firstInteraction(event)
      unlockAudio()
    }
    document.addEventListener('click', firstInteraction, true)
    document.addEventListener('pointerdown', unlockAudio)
    document.addEventListener('keydown', gesture, true)
    return () => {
      document.removeEventListener('click', firstInteraction, true)
      document.removeEventListener('pointerdown', unlockAudio)
      document.removeEventListener('keydown', gesture, true)
    }
  }, [])
  useEffect(() => {
    if (['practice', 'create', 'join', 'lobby'].includes(screen)) void import('./game/World')
  }, [screen])
  switch (screen) {
    case 'outro':
      return <Film outro />
    case 'intro':
      return <Film />
    case 'menu':
      return (
        <>
          <Title />
          {issue && (
            <button className="toast" onClick={() => set({ issue: '' })}>
              {issue}　×
            </button>
          )}
        </>
      )
    case 'exit':
      return <Exit />
    case 'settings':
      return <OptionsPage />
    case 'guide':
      return <Guide />
    case 'lobby':
      return <Lobby />
    case 'results':
    case 'game':
      return (
        <>
          {screen === 'game' && (
            <Suspense fallback={null}>
              <World />
            </Suspense>
          )}
          {capture === 'playing' || capture === 'escaping' ? (
            <CaptureFilm escape={capture === 'escaping'} />
          ) : screen === 'game' ? (
            <Hud />
          ) : (
            <Results />
          )}
        </>
      )
    default:
      return <Entry />
  }
}

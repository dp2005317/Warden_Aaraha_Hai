import { lazy, Suspense, useEffect } from 'react'
import { useSession, set } from './stores/session'
import { CaptureFilm, Film, Title } from './screens/Title'
import { Entry, Guide, Lobby, Results, OptionsPage, Exit } from './screens/Pages'
import { Hud } from './game/Hud'
import { firstMobileTap } from './fullscreen'
import { unlock } from './game/audio'
const World = lazy(() => import('./game/World'))
export default function App() {
  const { screen, issue, capture } = useSession()
  useEffect(() => {
    function gesture() {
      if (useSession.getState().screen !== 'intro') unlock()
    }
    document.addEventListener('click', firstMobileTap, true)
    document.addEventListener('pointerdown', gesture)
    document.addEventListener('keydown', gesture)
    return () => {
      document.removeEventListener('click', firstMobileTap, true)
      document.removeEventListener('pointerdown', gesture)
      document.removeEventListener('keydown', gesture)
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

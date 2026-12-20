import { createRoot } from 'react-dom/client'
import '@fontsource/barlow-condensed/600.css'
import '@fontsource/barlow-condensed/700.css'
import '@fontsource/ibm-plex-mono/500.css'
import '@fontsource-variable/inter/wght.css'
import './style.css'
import './game/hud.css'
import App from './App'
createRoot(document.getElementById('root')!).render(<App />)

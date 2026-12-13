import React from 'react'
import ReactDOM from 'react-dom/client'
import App from './App'
import { MiniPlayer } from './components/MiniPlayer'
import { initTheme } from './store/theme'
import './index.css'

initTheme()

// Jendela mini player memuat renderer yang sama dengan hash "#mini".
const isMini = window.location.hash === '#mini'

ReactDOM.createRoot(document.getElementById('root') as HTMLElement).render(
  <React.StrictMode>{isMini ? <MiniPlayer /> : <App />}</React.StrictMode>
)

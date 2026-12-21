import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'

// Fonts are bundled (the CSP allows no remote loads). All SIL OFL 1.1.
import '@fontsource-variable/bricolage-grotesque'
import '@fontsource/caveat/600.css'
import '@fontsource-variable/jetbrains-mono'
import './styles.css'

import { App } from './App'
import { applyStoredTheme } from './theme'

applyStoredTheme()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>
)

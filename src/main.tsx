import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router'
import '@fontsource-variable/inter'
import '@fontsource/barlow-condensed/600.css'
import '@fontsource/barlow-condensed/700.css'
import '@fontsource/barlow-condensed/800.css'
import './index.css'
import App from './App.tsx'
import { startInstallPromptListener } from './lib/installPrompt'
import { registerServiceWorker } from './lib/serviceWorker'
import { startHaptics } from './lib/haptics'
import { watchSystemTheme } from './lib/theme'

startInstallPromptListener()
registerServiceWorker()
startHaptics()
watchSystemTheme()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <BrowserRouter>
      <App />
    </BrowserRouter>
  </StrictMode>,
)

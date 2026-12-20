import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import './design-system.css'
import './ui-polish.css'
import './evently-motion.css'
import './evently-theme.css'
import './evently-reimagined.css'
import './evently-pages.css'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)

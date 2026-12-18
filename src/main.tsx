import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App'
import { InAppGate } from './components/InAppGate'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <InAppGate>
      <App />
    </InAppGate>
  </StrictMode>,
)

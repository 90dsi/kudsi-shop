import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App'
import { GameProvider } from './state/GameProvider'
import './styles/global.css'
import './styles/components.css'
import './styles/menu.css'
import './styles/screens.css'
import './styles/game.css'
import './styles/arcade.css'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <GameProvider>
      <App />
    </GameProvider>
  </StrictMode>,
)

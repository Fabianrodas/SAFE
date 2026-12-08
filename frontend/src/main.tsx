import { StrictMode } from 'react'
import { LazyMotion } from 'motion/react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import { AuthProvider } from './auth/AuthContext'
import './index.css'
import App from './App'

const loadMotionFeatures = () => import('./lib/motion-features').then((module) => module.default)

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    {/* `strict` hace fallar cualquier `motion.*` que cargue el paquete completo: usa `m.*`. */}
    <LazyMotion features={loadMotionFeatures} strict>
      <BrowserRouter>
        <AuthProvider>
          <App />
        </AuthProvider>
      </BrowserRouter>
    </LazyMotion>
  </StrictMode>,
)

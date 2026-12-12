import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { MotionConfig } from 'motion/react'
import { createBrowserRouter, RouterProvider } from 'react-router'
import './index.css'
import App from './App.tsx'
import { AuthProvider } from './features/auth/AuthProvider'

// a data router (rather than <BrowserRouter>) so the interview page can block leaving with useBlocker;
// the routes themselves stay in App's <Routes>
const router = createBrowserRouter([
  { path: '*', element: <AuthProvider><App /></AuthProvider> },
])

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    {/* reducedMotion="user": people who ask their system for less motion get no movement, only fades */}
    <MotionConfig reducedMotion="user">
      <RouterProvider router={router} />
    </MotionConfig>
  </StrictMode>,
)

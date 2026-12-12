import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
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
    <RouterProvider router={router} />
  </StrictMode>,
)

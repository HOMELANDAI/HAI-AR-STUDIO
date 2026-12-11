import React, { Suspense, lazy } from 'react'
import ReactDOM from 'react-dom/client'
import './styles.css'

// Only the dedicated program route imports the vision/renderer runtime.
const Page = window.location.pathname.replace(/\/$/, '') === '/program'
  ? lazy(() => import('./features/program/ProgramPage'))
  : lazy(() => import('./App'))

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode><Suspense fallback={<div role="status">Loading HAI Studio...</div>}><Page /></Suspense></React.StrictMode>,
)

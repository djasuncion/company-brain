import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'

export function App() {
  return (
    <main>
      <h1>Company Brain</h1>
      <p>Demo data, invented company. Nothing has been run yet.</p>
    </main>
  )
}

const root = document.getElementById('root')
if (root) createRoot(root).render(<StrictMode><App /></StrictMode>)

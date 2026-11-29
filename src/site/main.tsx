import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import type { Replay } from '../score/replay.ts'
import { App } from './App.tsx'
import data from './generated/replay.json'
import './styles.css'

const root = document.getElementById('root')
if (root) {
  createRoot(root).render(
    <StrictMode>
      <App replay={data as unknown as Replay | null} />
    </StrictMode>,
  )
}

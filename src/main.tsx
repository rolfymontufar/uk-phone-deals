/** Composition root for the web app: wires the snapshot reader into the UI. */
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { HttpSnapshotReader } from './adapters/repositories/HttpSnapshotReader'
import { App } from './ui/App'
import './ui/styles.css'

const reader = new HttpSnapshotReader(`${import.meta.env.BASE_URL}data/deals.json`)

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App reader={reader} />
  </StrictMode>,
)

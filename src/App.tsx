import { useState, useEffect } from 'react'
import { createPortal } from 'react-dom'
import { BrowserRouter, Routes, Route } from 'react-router-dom'
import { FileExplorer } from '@/components/FileExplorer'
import { EditorWindow } from '@/components/EditorWindow'
import { MediaViewer } from '@/components/MediaViewer'
import { api } from '@/lib/api'

interface OpenWindow {
  id: string
  type: 'editor' | 'media'
  path: string
  name: string
}

function AppContent() {
  const [windows, setWindows] = useState<OpenWindow[]>([])
  const [initialized, setInitialized] = useState(false)
  const [initError, setInitError] = useState<string | null>(null)

  useEffect(() => {
    api.initialize()
      .then(() => setInitialized(true))
      .catch(err => setInitError(err.message))
  }, [])

  const openEditor = (path: string, name: string) => {
    const existing = windows.find(w => w.path === path && w.type === 'editor')
    if (existing) {
      focusWindow(existing.id)
      return
    }

    const id = `editor-${Date.now()}`
    const newWindow = window.open('', id, 'width=900,height=700')
    if (!newWindow) {
      alert('Please allow popups for this site')
      return
    }

    setWindows(prev => [...prev, { id, type: 'editor', path, name }])
  }

  const openMedia = (path: string, name: string) => {
    const existing = windows.find(w => w.path === path && w.type === 'media')
    if (existing) {
      focusWindow(existing.id)
      return
    }

    const id = `media-${Date.now()}`
    const newWindow = window.open('', id, 'width=900,height=700')
    if (!newWindow) {
      alert('Please allow popups for this site')
      return
    }

    setWindows(prev => [...prev, { id, type: 'media', path, name }])
  }

  const focusWindow = (id: string) => {
    const win = window.open('', id)
    win?.focus()
  }

  const closeWindow = (id: string) => {
    setWindows(prev => prev.filter(w => w.id !== id))
  }

  if (initError) {
    return (
      <div className="h-full flex items-center justify-center">
        <div className="text-center">
          <div className="text-destructive text-lg mb-2">Connection Error</div>
          <div className="text-muted-foreground">{initError}</div>
          <button
            onClick={() => window.location.reload()}
            className="mt-4 px-4 py-2 bg-primary text-primary-foreground rounded"
          >
            Retry
          </button>
        </div>
      </div>
    )
  }

  if (!initialized) {
    return (
      <div className="h-full flex items-center justify-center">
        <div className="text-center">
          <div className="text-lg mb-2">Establishing secure connection...</div>
          <div className="text-sm text-muted-foreground">Performing key exchange</div>
        </div>
      </div>
    )
  }

  return (
    <>
      <Routes>
        <Route
          path="*"
          element={
            <FileExplorer
              onOpenEditor={openEditor}
              onOpenMedia={openMedia}
            />
          }
        />
      </Routes>

      {windows.map(win => (
        <WindowPortal key={win.id} windowId={win.id} onClose={() => closeWindow(win.id)}>
          {win.type === 'editor' ? (
            <EditorWindow
              path={win.path}
              name={win.name}
              onClose={() => closeWindow(win.id)}
            />
          ) : (
            <MediaViewer
              path={win.path}
              name={win.name}
              onClose={() => closeWindow(win.id)}
            />
          )}
        </WindowPortal>
      ))}
    </>
  )
}

interface WindowPortalProps {
  windowId: string
  onClose: () => void
  children: React.ReactNode
}

function WindowPortal({ windowId, onClose, children }: WindowPortalProps) {
  const [container, setContainer] = useState<HTMLDivElement | null>(null)

  useEffect(() => {
    const externalWindow = window.open('', windowId)
    if (!externalWindow) {
      onClose()
      return
    }

    externalWindow.document.title = 'Files'
    externalWindow.document.body.innerHTML = ''
    externalWindow.document.body.style.margin = '0'
    externalWindow.document.body.style.padding = '0'
    externalWindow.document.body.style.height = '100vh'
    externalWindow.document.body.style.overflow = 'hidden'

    const styleSheets = document.querySelectorAll('link[rel="stylesheet"], style')
    styleSheets.forEach(sheet => {
      const clone = sheet.cloneNode(true)
      externalWindow.document.head.appendChild(clone)
    })

    const div = externalWindow.document.createElement('div')
    div.style.height = '100%'
    externalWindow.document.body.appendChild(div)

    externalWindow.addEventListener('beforeunload', onClose)

    setContainer(div)

    return () => {
      externalWindow.removeEventListener('beforeunload', onClose)
    }
  }, [windowId, onClose])

  if (!container) return null

  return createPortal(children, container)
}

export default function App() {
  return (
    <BrowserRouter>
      <AppContent />
    </BrowserRouter>
  )
}

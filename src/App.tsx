import { useState, useEffect } from 'react'
import { BrowserRouter, Routes, Route, useLocation, useSearchParams } from 'react-router-dom'
import { FileExplorer } from '@/components/FileExplorer'
import { EditorWindow } from '@/components/EditorWindow'
import { MediaViewer } from '@/components/MediaViewer'
import { api } from '@/lib/api'

function AppContent() {
  const location = useLocation()
  const [searchParams] = useSearchParams()
  const [initialized, setInitialized] = useState(false)
  const [initError, setInitError] = useState<string | null>(null)

  const currentPath = decodeURIComponent(location.pathname) || '/'
  const launchMode = searchParams.get('launch')

  useEffect(() => {
    api.initialize()
      .then(() => setInitialized(true))
      .catch(err => setInitError(err.message))
  }, [])

  const openEditor = (path: string, name: string) => {
    const url = `${encodeURIComponent(path).replace(/%2F/g, '/')}?launch=editor`
    window.open(url, `editor-${path}`, 'width=900,height=700')
  }

  const openMedia = (path: string, name: string) => {
    const url = `${encodeURIComponent(path).replace(/%2F/g, '/')}?launch=media`
    window.open(url, `media-${path}`, 'width=900,height=700')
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

  // launch=editor: Open editor for the file at current path
  if (launchMode === 'editor') {
    const fileName = currentPath.split('/').pop() || 'Untitled'
    return <EditorWindow path={currentPath} name={fileName} />
  }

  // launch=media: Open media viewer for the file at current path
  if (launchMode === 'media') {
    const fileName = currentPath.split('/').pop() || 'Media'
    return <MediaViewer path={currentPath} name={fileName} />
  }

  // Default: File explorer
  return (
    <FileExplorer
      onOpenEditor={openEditor}
      onOpenMedia={openMedia}
    />
  )
}

export default function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="*" element={<AppContent />} />
      </Routes>
    </BrowserRouter>
  )
}

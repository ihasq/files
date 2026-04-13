import { useEffect, useState, useCallback, useRef } from 'react'
import { useNavigate, useLocation } from 'react-router-dom'
import { api } from '@/lib/api'
import type { FileEntry, ClipboardState } from '@/lib/types'
import { formatBytes, formatDate, isMediaFile, cn } from '@/lib/utils'
import { FileIcon } from './FileIcon'
import { PropertiesDialog } from './PropertiesDialog'
import { Sidebar } from './Sidebar'
import { ScrollArea } from '@/components/ui/scroll-area'
import { Button } from '@/components/ui/button'
import { Slider } from '@/components/ui/slider'
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuTrigger,
} from '@/components/ui/context-menu'
import {
  ChevronRight,
  ChevronUp,
  ChevronDown,
  Home,
  RefreshCw,
  Upload,
  FolderPlus,
  Copy,
  Scissors,
  ClipboardPaste,
  Trash2,
  Download,
  Info,
  FileEdit,
  Loader2,
  List,
  LayoutGrid,
  Star,
  PanelLeftClose,
  PanelLeft,
  ZoomIn,
  ZoomOut,
} from 'lucide-react'

type ViewMode = 'list' | 'grid'
type SortKey = 'name' | 'size' | 'mtime'
type SortOrder = 'asc' | 'desc'

interface FileExplorerProps {
  onOpenEditor: (path: string, name: string) => void
  onOpenMedia: (path: string, name: string) => void
}

export function FileExplorer({ onOpenEditor, onOpenMedia }: FileExplorerProps) {
  const navigate = useNavigate()
  const location = useLocation()
  const currentPath = decodeURIComponent(location.pathname) || '/'

  const [files, setFiles] = useState<FileEntry[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [selectedFiles, setSelectedFiles] = useState<Set<string>>(new Set())
  const [clipboard, setClipboard] = useState<ClipboardState | null>(null)
  const [propertiesPath, setPropertiesPath] = useState<string | null>(null)
  const [isDragging, setIsDragging] = useState(false)
  const [uploading, setUploading] = useState(false)
  const [renaming, setRenaming] = useState<string | null>(null)
  const [newName, setNewName] = useState('')

  // View settings
  const [viewMode, setViewMode] = useState<ViewMode>('list')
  const [zoom, setZoom] = useState(100)
  const [sidebarOpen, setSidebarOpen] = useState(true)
  const [sortKey, setSortKey] = useState<SortKey>('name')
  const [sortOrder, setSortOrder] = useState<SortOrder>('asc')
  const [favorites, setFavorites] = useState<string[]>(() => {
    const saved = localStorage.getItem('files-favorites')
    return saved ? JSON.parse(saved) : []
  })

  const dropRef = useRef<HTMLDivElement>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)

  // Save favorites to localStorage
  useEffect(() => {
    localStorage.setItem('files-favorites', JSON.stringify(favorites))
  }, [favorites])

  const sortFiles = useCallback((fileList: FileEntry[]) => {
    return [...fileList].sort((a, b) => {
      // Directories always come first
      if (a.isDirectory !== b.isDirectory) {
        return a.isDirectory ? -1 : 1
      }

      let cmp = 0
      switch (sortKey) {
        case 'name':
          cmp = a.name.localeCompare(b.name)
          break
        case 'size':
          cmp = a.size - b.size
          break
        case 'mtime':
          cmp = a.mtime - b.mtime
          break
      }

      return sortOrder === 'asc' ? cmp : -cmp
    })
  }, [sortKey, sortOrder])

  const loadDirectory = useCallback(async () => {
    setLoading(true)
    setError(null)
    setSelectedFiles(new Set())

    try {
      const result = await api.list(currentPath)
      setFiles(sortFiles(result.files))
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load directory')
    } finally {
      setLoading(false)
    }
  }, [currentPath, sortFiles])

  useEffect(() => {
    loadDirectory()
  }, [loadDirectory])

  // Re-sort when sort settings change
  useEffect(() => {
    if (files.length > 0) {
      setFiles(sortFiles(files))
    }
  }, [sortKey, sortOrder])

  const handleSort = (key: SortKey) => {
    if (sortKey === key) {
      setSortOrder(sortOrder === 'asc' ? 'desc' : 'asc')
    } else {
      setSortKey(key)
      setSortOrder('asc')
    }
  }

  const SortIndicator = ({ columnKey }: { columnKey: SortKey }) => {
    if (sortKey !== columnKey) return null
    return sortOrder === 'asc'
      ? <ChevronUp className="h-3 w-3 inline ml-1" />
      : <ChevronDown className="h-3 w-3 inline ml-1" />
  }

  const navigateTo = (path: string) => {
    navigate(encodeURIComponent(path).replace(/%2F/g, '/'))
  }

  const handleFileClick = (file: FileEntry, e: React.MouseEvent) => {
    if (e.ctrlKey || e.metaKey) {
      setSelectedFiles(prev => {
        const next = new Set(prev)
        if (next.has(file.path)) {
          next.delete(file.path)
        } else {
          next.add(file.path)
        }
        return next
      })
    } else if (e.shiftKey && selectedFiles.size > 0) {
      const lastSelected = Array.from(selectedFiles).pop()!
      const lastIndex = files.findIndex(f => f.path === lastSelected)
      const currentIndex = files.findIndex(f => f.path === file.path)
      const [start, end] = [Math.min(lastIndex, currentIndex), Math.max(lastIndex, currentIndex)]
      const range = files.slice(start, end + 1).map(f => f.path)
      setSelectedFiles(new Set([...selectedFiles, ...range]))
    } else {
      setSelectedFiles(new Set([file.path]))
    }
  }

  const handleFileDoubleClick = (file: FileEntry) => {
    if (file.isDirectory) {
      navigateTo(file.path)
    } else if (isMediaFile(file.name)) {
      onOpenMedia(file.path, file.name)
    } else {
      onOpenEditor(file.path, file.name)
    }
  }

  const handleCopy = () => {
    const selected = files.filter(f => selectedFiles.has(f.path))
    if (selected.length === 0) return
    setClipboard({ files: selected, operation: 'copy' })
  }

  const handleCut = () => {
    const selected = files.filter(f => selectedFiles.has(f.path))
    if (selected.length === 0) return
    setClipboard({ files: selected, operation: 'cut' })
  }

  const handlePaste = async () => {
    if (!clipboard) return

    try {
      const sources = clipboard.files.map(f => f.path)
      if (clipboard.operation === 'copy') {
        await api.copy(sources, currentPath)
      } else {
        await api.move(sources, currentPath)
        setClipboard(null)
      }
      loadDirectory()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Paste failed')
    }
  }

  const handleDelete = async () => {
    const selected = files.filter(f => selectedFiles.has(f.path))
    if (selected.length === 0) return

    const names = selected.map(f => f.name).join(', ')
    if (!confirm(`Delete ${names}?`)) return

    try {
      await api.delete(selected.map(f => f.path))
      setSelectedFiles(new Set())
      loadDirectory()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Delete failed')
    }
  }

  const handleDownload = async (file: FileEntry) => {
    try {
      const blob = await api.downloadFile(file.path)
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = file.name
      a.click()
      URL.revokeObjectURL(url)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Download failed')
    }
  }

  const handleCreateFolder = async () => {
    const name = prompt('Folder name:')
    if (!name) return

    try {
      const path = currentPath === '/' ? `/${name}` : `${currentPath}/${name}`
      await api.createFolder(path)
      loadDirectory()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create folder')
    }
  }

  const handleRename = async (file: FileEntry) => {
    setRenaming(file.path)
    setNewName(file.name)
  }

  const submitRename = async (file: FileEntry) => {
    if (!newName || newName === file.name) {
      setRenaming(null)
      return
    }

    try {
      const newPath = currentPath === '/'
        ? `/${newName}`
        : `${currentPath}/${newName}`
      await api.rename(file.path, newPath)
      setRenaming(null)
      loadDirectory()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Rename failed')
    }
  }

  const handleToggleFavorite = () => {
    if (favorites.includes(currentPath)) {
      setFavorites(favorites.filter(f => f !== currentPath))
    } else {
      setFavorites([...favorites, currentPath])
    }
  }

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault()
    e.stopPropagation()
    setIsDragging(true)
  }

  const handleDragLeave = (e: React.DragEvent) => {
    e.preventDefault()
    e.stopPropagation()
    if (e.currentTarget === dropRef.current) {
      setIsDragging(false)
    }
  }

  const handleDrop = async (e: React.DragEvent) => {
    e.preventDefault()
    e.stopPropagation()
    setIsDragging(false)

    const items = Array.from(e.dataTransfer.files)
    if (items.length === 0) return

    setUploading(true)
    try {
      for (const file of items) {
        await api.uploadFile(currentPath, file)
      }
      loadDirectory()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Upload failed')
    } finally {
      setUploading(false)
    }
  }

  const handleFileInputChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const items = Array.from(e.target.files || [])
    if (items.length === 0) return

    setUploading(true)
    try {
      for (const file of items) {
        await api.uploadFile(currentPath, file)
      }
      loadDirectory()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Upload failed')
    } finally {
      setUploading(false)
      if (fileInputRef.current) {
        fileInputRef.current.value = ''
      }
    }
  }

  const pathParts = currentPath.split('/').filter(Boolean)

  // Calculate sizes based on zoom
  const iconSize = Math.round(20 * (zoom / 100))
  const gridIconSize = Math.round(48 * (zoom / 100))
  const fontSize = Math.round(14 * (zoom / 100))
  const gridItemSize = Math.round(100 * (zoom / 100))

  const renderContextMenu = (file: FileEntry) => (
    <ContextMenuContent>
      {file.isDirectory ? (
        <ContextMenuItem onClick={() => navigateTo(file.path)}>
          Open
        </ContextMenuItem>
      ) : (
        <>
          {isMediaFile(file.name) ? (
            <ContextMenuItem onClick={() => onOpenMedia(file.path, file.name)}>
              Open
            </ContextMenuItem>
          ) : (
            <ContextMenuItem onClick={() => onOpenEditor(file.path, file.name)}>
              <FileEdit className="h-4 w-4 mr-2" />
              Edit
            </ContextMenuItem>
          )}
        </>
      )}
      <ContextMenuSeparator />
      <ContextMenuItem onClick={handleCopy}>
        <Copy className="h-4 w-4 mr-2" />
        Copy
      </ContextMenuItem>
      <ContextMenuItem onClick={handleCut}>
        <Scissors className="h-4 w-4 mr-2" />
        Cut
      </ContextMenuItem>
      <ContextMenuSeparator />
      <ContextMenuItem onClick={() => handleRename(file)}>
        Rename
      </ContextMenuItem>
      <ContextMenuItem onClick={() => handleDownload(file)}>
        <Download className="h-4 w-4 mr-2" />
        Download
      </ContextMenuItem>
      <ContextMenuSeparator />
      <ContextMenuItem
        onClick={handleDelete}
        className="text-destructive focus:text-destructive"
      >
        <Trash2 className="h-4 w-4 mr-2" />
        Delete
      </ContextMenuItem>
      <ContextMenuSeparator />
      <ContextMenuItem onClick={() => setPropertiesPath(file.path)}>
        <Info className="h-4 w-4 mr-2" />
        Properties
      </ContextMenuItem>
    </ContextMenuContent>
  )

  const renderBackgroundContextMenu = () => (
    <ContextMenuContent>
      {clipboard && (
        <>
          <ContextMenuItem onClick={handlePaste}>
            <ClipboardPaste className="h-4 w-4 mr-2" />
            Paste ({clipboard.files.length} items)
          </ContextMenuItem>
          <ContextMenuSeparator />
        </>
      )}
      <ContextMenuItem onClick={handleCreateFolder}>
        <FolderPlus className="h-4 w-4 mr-2" />
        New Folder
      </ContextMenuItem>
      <ContextMenuItem onClick={() => fileInputRef.current?.click()}>
        <Upload className="h-4 w-4 mr-2" />
        Upload Files
      </ContextMenuItem>
      <ContextMenuSeparator />
      <ContextMenuItem onClick={loadDirectory}>
        <RefreshCw className="h-4 w-4 mr-2" />
        Refresh
      </ContextMenuItem>
    </ContextMenuContent>
  )

  const renderListView = () => (
    <table className="w-full" style={{ fontSize: `${fontSize}px` }}>
      <thead>
        <tr className="border-b text-left text-muted-foreground">
          <th
            className="p-2 font-medium cursor-pointer hover:text-foreground select-none"
            onClick={() => handleSort('name')}
          >
            Name <SortIndicator columnKey="name" />
          </th>
          <th
            className="p-2 font-medium w-24 cursor-pointer hover:text-foreground select-none"
            onClick={() => handleSort('size')}
          >
            Size <SortIndicator columnKey="size" />
          </th>
          <th
            className="p-2 font-medium w-40 cursor-pointer hover:text-foreground select-none"
            onClick={() => handleSort('mtime')}
          >
            Modified <SortIndicator columnKey="mtime" />
          </th>
        </tr>
      </thead>
      <tbody>
        {files.map(file => (
          <ContextMenu key={file.path}>
            <ContextMenuTrigger asChild>
              <tr
                className={cn(
                  'file-item cursor-pointer border-b border-transparent',
                  selectedFiles.has(file.path) && 'selected'
                )}
                onClick={(e) => handleFileClick(file, e)}
                onDoubleClick={() => handleFileDoubleClick(file)}
              >
                <td className="p-2">
                  <div className="flex items-center gap-2">
                    <FileIcon
                      name={file.name}
                      isDirectory={file.isDirectory}
                      className={`h-${Math.round(iconSize / 4)} w-${Math.round(iconSize / 4)}`}
                      style={{ width: iconSize, height: iconSize }}
                    />
                    {renaming === file.path ? (
                      <input
                        type="text"
                        value={newName}
                        onChange={(e) => setNewName(e.target.value)}
                        onBlur={() => submitRename(file)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') submitRename(file)
                          if (e.key === 'Escape') setRenaming(null)
                        }}
                        className="flex-1 px-1 py-0.5 border rounded bg-background"
                        autoFocus
                        onClick={(e) => e.stopPropagation()}
                      />
                    ) : (
                      <span className="truncate">{file.name}</span>
                    )}
                  </div>
                </td>
                <td className="p-2 text-muted-foreground">
                  {file.isDirectory ? '-' : formatBytes(file.size)}
                </td>
                <td className="p-2 text-muted-foreground">
                  {formatDate(file.mtime)}
                </td>
              </tr>
            </ContextMenuTrigger>
            {renderContextMenu(file)}
          </ContextMenu>
        ))}
      </tbody>
    </table>
  )

  const renderGridView = () => (
    <div
      className="grid gap-2 p-2"
      style={{
        gridTemplateColumns: `repeat(auto-fill, minmax(${gridItemSize}px, 1fr))`,
      }}
    >
      {files.map(file => (
        <ContextMenu key={file.path}>
          <ContextMenuTrigger asChild>
            <div
              className={cn(
                'file-item flex flex-col items-center p-2 rounded-lg cursor-pointer',
                selectedFiles.has(file.path) && 'selected'
              )}
              onClick={(e) => handleFileClick(file, e)}
              onDoubleClick={() => handleFileDoubleClick(file)}
            >
              <FileIcon
                name={file.name}
                isDirectory={file.isDirectory}
                style={{ width: gridIconSize, height: gridIconSize }}
              />
              {renaming === file.path ? (
                <input
                  type="text"
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  onBlur={() => submitRename(file)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') submitRename(file)
                    if (e.key === 'Escape') setRenaming(null)
                  }}
                  className="w-full mt-1 px-1 py-0.5 border rounded bg-background text-center text-xs"
                  autoFocus
                  onClick={(e) => e.stopPropagation()}
                />
              ) : (
                <span
                  className="mt-1 text-center truncate w-full"
                  style={{ fontSize: `${Math.max(fontSize * 0.85, 10)}px` }}
                  title={file.name}
                >
                  {file.name}
                </span>
              )}
            </div>
          </ContextMenuTrigger>
          {renderContextMenu(file)}
        </ContextMenu>
      ))}
    </div>
  )

  return (
    <div className="h-full flex">
      {/* Sidebar */}
      {sidebarOpen && (
        <Sidebar
          currentPath={currentPath}
          onNavigate={navigateTo}
          favorites={favorites}
        />
      )}

      {/* Main content */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Toolbar */}
        <div className="flex items-center gap-2 p-2 border-b bg-muted/50">
          <Button
            variant="ghost"
            size="icon"
            onClick={() => setSidebarOpen(!sidebarOpen)}
            title={sidebarOpen ? 'Hide sidebar' : 'Show sidebar'}
          >
            {sidebarOpen ? <PanelLeftClose className="h-4 w-4" /> : <PanelLeft className="h-4 w-4" />}
          </Button>

          <Button variant="ghost" size="icon" onClick={() => navigateTo('/')}>
            <Home className="h-4 w-4" />
          </Button>
          <Button variant="ghost" size="icon" onClick={loadDirectory}>
            <RefreshCw className="h-4 w-4" />
          </Button>
          <Button variant="ghost" size="icon" onClick={() => fileInputRef.current?.click()}>
            <Upload className="h-4 w-4" />
          </Button>
          <Button variant="ghost" size="icon" onClick={handleCreateFolder}>
            <FolderPlus className="h-4 w-4" />
          </Button>
          <Button
            variant="ghost"
            size="icon"
            onClick={handleToggleFavorite}
            title={favorites.includes(currentPath) ? 'Remove from favorites' : 'Add to favorites'}
          >
            <Star className={cn('h-4 w-4', favorites.includes(currentPath) && 'fill-yellow-500 text-yellow-500')} />
          </Button>

          <div className="h-4 w-px bg-border mx-1" />

          {/* View mode toggle */}
          <Button
            variant={viewMode === 'list' ? 'secondary' : 'ghost'}
            size="icon"
            onClick={() => setViewMode('list')}
            title="List view"
          >
            <List className="h-4 w-4" />
          </Button>
          <Button
            variant={viewMode === 'grid' ? 'secondary' : 'ghost'}
            size="icon"
            onClick={() => setViewMode('grid')}
            title="Grid view"
          >
            <LayoutGrid className="h-4 w-4" />
          </Button>

          <div className="h-4 w-px bg-border mx-1" />

          {/* Zoom controls */}
          <ZoomOut className="h-4 w-4 text-muted-foreground" />
          <Slider
            min={50}
            max={200}
            step={10}
            value={zoom}
            onValueChange={setZoom}
            className="w-24"
            title={`Zoom: ${zoom}%`}
          />
          <ZoomIn className="h-4 w-4 text-muted-foreground" />
          <span className="text-xs text-muted-foreground w-10">{zoom}%</span>

          {/* Path breadcrumb */}
          <div className="flex-1 flex items-center gap-1 px-2 py-1 bg-background rounded border text-sm overflow-x-auto ml-2">
            <button
              onClick={() => navigateTo('/')}
              className="hover:text-primary shrink-0"
            >
              /
            </button>
            {pathParts.map((part, i) => (
              <span key={i} className="flex items-center shrink-0">
                <ChevronRight className="h-3 w-3 text-muted-foreground" />
                <button
                  onClick={() => navigateTo('/' + pathParts.slice(0, i + 1).join('/'))}
                  className="hover:text-primary"
                >
                  {part}
                </button>
              </span>
            ))}
          </div>
        </div>

        {error && (
          <div className="p-2 bg-destructive/10 text-destructive text-sm">
            {error}
            <button onClick={() => setError(null)} className="ml-2 underline">
              Dismiss
            </button>
          </div>
        )}

        <input
          ref={fileInputRef}
          type="file"
          multiple
          className="hidden"
          onChange={handleFileInputChange}
        />

        <ContextMenu>
          <ContextMenuTrigger asChild>
            <div
              ref={dropRef}
              className={cn(
                'flex-1 relative',
                isDragging && 'drop-zone-active border-2 border-dashed'
              )}
              onDragOver={handleDragOver}
              onDragLeave={handleDragLeave}
              onDrop={handleDrop}
              onClick={(e) => {
                if (e.target === e.currentTarget) {
                  setSelectedFiles(new Set())
                }
              }}
            >
              {(loading || uploading) && (
                <div className="absolute inset-0 bg-background/80 flex items-center justify-center z-10">
                  <Loader2 className="h-8 w-8 animate-spin" />
                </div>
              )}

              {isDragging && (
                <div className="absolute inset-0 flex items-center justify-center bg-primary/5 z-10 pointer-events-none">
                  <div className="text-lg font-medium">Drop files to upload</div>
                </div>
              )}

              <ScrollArea className="h-full">
                <div className="p-2">
                  {viewMode === 'list' ? renderListView() : renderGridView()}

                  {!loading && files.length === 0 && (
                    <div className="text-center text-muted-foreground py-8">
                      This folder is empty
                    </div>
                  )}
                </div>
              </ScrollArea>
            </div>
          </ContextMenuTrigger>
          {renderBackgroundContextMenu()}
        </ContextMenu>

        <div className="flex items-center justify-between px-4 py-1 border-t text-xs text-muted-foreground">
          <span>{files.length} items</span>
          {selectedFiles.size > 0 && (
            <span>{selectedFiles.size} selected</span>
          )}
          {clipboard && (
            <span>
              {clipboard.files.length} items in clipboard ({clipboard.operation})
            </span>
          )}
        </div>

        <PropertiesDialog
          path={propertiesPath}
          onClose={() => setPropertiesPath(null)}
        />
      </div>
    </div>
  )
}

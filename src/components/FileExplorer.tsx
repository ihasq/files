import { useEffect, useState, useCallback, useRef, useMemo } from 'react'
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
  Undo2,
  Redo2,
} from 'lucide-react'

type ViewMode = 'list' | 'grid'
type SortKey = 'name' | 'size' | 'mtime'
type SortOrder = 'asc' | 'desc'

interface SelectionBox {
  startX: number
  startY: number
  endX: number
  endY: number
}

interface DragState {
  isDragging: boolean
  files: FileEntry[]
  isCopy: boolean
}

type HistoryOperation =
  | { type: 'move'; sources: string[]; destination: string; originalPaths: string[] }
  | { type: 'copy'; sources: string[]; destination: string; copiedPaths: string[] }
  | { type: 'delete'; deletedFiles: { path: string; content?: string; isDirectory: boolean }[] }
  | { type: 'rename'; oldPath: string; newPath: string }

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
  const [isExternalDrag, setIsExternalDrag] = useState(false)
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

  // Marquee selection state
  const [selectionBox, setSelectionBox] = useState<SelectionBox | null>(null)
  const [isSelecting, setIsSelecting] = useState(false)

  // Internal drag state (for moving/copying files)
  const [dragState, setDragState] = useState<DragState>({ isDragging: false, files: [], isCopy: false })
  const [dropTarget, setDropTarget] = useState<string | null>(null)

  // Undo/Redo history
  const [undoStack, setUndoStack] = useState<HistoryOperation[]>([])
  const [redoStack, setRedoStack] = useState<HistoryOperation[]>([])

  const pushUndo = useCallback((op: HistoryOperation) => {
    setUndoStack(prev => [...prev, op])
    setRedoStack([]) // Clear redo stack on new operation
  }, [])

  const dropRef = useRef<HTMLDivElement>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)
  const contentRef = useRef<HTMLDivElement>(null)
  const fileElementsRef = useRef<Map<string, HTMLElement>>(new Map())

  // Save favorites to localStorage
  useEffect(() => {
    localStorage.setItem('files-favorites', JSON.stringify(favorites))
  }, [favorites])

  const loadDirectory = useCallback(async () => {
    setLoading(true)
    setError(null)
    setSelectedFiles(new Set())

    try {
      const result = await api.list(currentPath)
      setFiles(result.files)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load directory')
    } finally {
      setLoading(false)
    }
  }, [currentPath])

  // Sort files client-side (no loading state needed)
  const sortedFiles = useMemo(() => {
    return [...files].sort((a, b) => {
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
  }, [files, sortKey, sortOrder])

  useEffect(() => {
    loadDirectory()
  }, [loadDirectory])

  const handleUndo = useCallback(async () => {
    if (undoStack.length === 0) return

    const op = undoStack[undoStack.length - 1]
    setUndoStack(prev => prev.slice(0, -1))

    try {
      switch (op.type) {
        case 'move': {
          for (let i = 0; i < op.sources.length; i++) {
            const currentPath = op.sources[i]
            const originalPath = op.originalPaths[i]
            const originalDir = originalPath.substring(0, originalPath.lastIndexOf('/')) || '/'
            await api.move([currentPath], originalDir)
          }
          break
        }
        case 'copy': {
          await api.delete(op.copiedPaths)
          break
        }
        case 'rename': {
          await api.rename(op.newPath, op.oldPath)
          break
        }
      }
      setRedoStack(prev => [...prev, op])
      loadDirectory()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Undo failed')
    }
  }, [undoStack, loadDirectory])

  const handleRedo = useCallback(async () => {
    if (redoStack.length === 0) return

    const op = redoStack[redoStack.length - 1]
    setRedoStack(prev => prev.slice(0, -1))

    try {
      switch (op.type) {
        case 'move': {
          const sources = op.originalPaths
          await api.move(sources, op.destination)
          break
        }
        case 'copy': {
          await api.copy(op.sources, op.destination)
          break
        }
        case 'rename': {
          await api.rename(op.oldPath, op.newPath)
          break
        }
      }
      setUndoStack(prev => [...prev, op])
      loadDirectory()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Redo failed')
    }
  }, [redoStack, loadDirectory])

  // Keyboard shortcuts for undo/redo
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key === 'z' && !e.shiftKey) {
        e.preventDefault()
        handleUndo()
      } else if ((e.ctrlKey || e.metaKey) && (e.key === 'y' || (e.key === 'z' && e.shiftKey))) {
        e.preventDefault()
        handleRedo()
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [handleUndo, handleRedo])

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
      const lastIndex = sortedFiles.findIndex(f => f.path === lastSelected)
      const currentIndex = sortedFiles.findIndex(f => f.path === file.path)
      const [start, end] = [Math.min(lastIndex, currentIndex), Math.max(lastIndex, currentIndex)]
      const range = sortedFiles.slice(start, end + 1).map(f => f.path)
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
    const selected = sortedFiles.filter(f => selectedFiles.has(f.path))
    if (selected.length === 0) return
    setClipboard({ files: selected, operation: 'copy' })
  }

  const handleCut = () => {
    const selected = sortedFiles.filter(f => selectedFiles.has(f.path))
    if (selected.length === 0) return
    setClipboard({ files: selected, operation: 'cut' })
  }

  const handlePaste = async (targetPath?: string) => {
    if (!clipboard) return

    const destPath = targetPath || currentPath

    try {
      const sources = clipboard.files.map(f => f.path)
      if (clipboard.operation === 'copy') {
        await api.copy(sources, destPath)
        // Record copy operation for undo
        const copiedPaths = sources.map(src => {
          const name = src.split('/').pop()!
          return destPath === '/' ? `/${name}` : `${destPath}/${name}`
        })
        pushUndo({ type: 'copy', sources, destination: destPath, copiedPaths })
      } else {
        // Record original paths for undo
        const originalPaths = sources.map(src => src)
        await api.move(sources, destPath)
        const movedPaths = sources.map(src => {
          const name = src.split('/').pop()!
          return destPath === '/' ? `/${name}` : `${destPath}/${name}`
        })
        pushUndo({ type: 'move', sources: movedPaths, destination: destPath, originalPaths })
        setClipboard(null)
      }
      loadDirectory()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Paste failed')
    }
  }

  const handleDelete = async () => {
    const selected = sortedFiles.filter(f => selectedFiles.has(f.path))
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
      pushUndo({ type: 'rename', oldPath: file.path, newPath })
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

  // External file drag (upload)
  const handleExternalDragOver = (e: React.DragEvent) => {
    e.preventDefault()
    e.stopPropagation()
    if (e.dataTransfer.types.includes('Files')) {
      setIsExternalDrag(true)
    }
  }

  const handleExternalDragLeave = (e: React.DragEvent) => {
    e.preventDefault()
    e.stopPropagation()
    if (e.currentTarget === dropRef.current) {
      setIsExternalDrag(false)
    }
  }

  const handleExternalDrop = async (e: React.DragEvent) => {
    e.preventDefault()
    e.stopPropagation()
    setIsExternalDrag(false)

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

  // Marquee selection handlers
  const handleContentMouseDown = (e: React.MouseEvent) => {
    // Only start selection if clicking on background (not on a file item)
    if ((e.target as HTMLElement).closest('.file-item')) return
    if (e.button !== 0) return // Left click only

    const rect = contentRef.current?.getBoundingClientRect()
    if (!rect) return

    const x = e.clientX - rect.left + (contentRef.current?.scrollLeft || 0)
    const y = e.clientY - rect.top + (contentRef.current?.scrollTop || 0)

    setIsSelecting(true)
    setSelectionBox({ startX: x, startY: y, endX: x, endY: y })

    if (!e.ctrlKey && !e.metaKey && !e.shiftKey) {
      setSelectedFiles(new Set())
    }
  }

  const handleContentMouseMove = (e: React.MouseEvent) => {
    if (!isSelecting || !selectionBox) return

    const rect = contentRef.current?.getBoundingClientRect()
    if (!rect) return

    const x = e.clientX - rect.left + (contentRef.current?.scrollLeft || 0)
    const y = e.clientY - rect.top + (contentRef.current?.scrollTop || 0)

    setSelectionBox({ ...selectionBox, endX: x, endY: y })

    // Check which files are within the selection box
    const boxLeft = Math.min(selectionBox.startX, x)
    const boxRight = Math.max(selectionBox.startX, x)
    const boxTop = Math.min(selectionBox.startY, y)
    const boxBottom = Math.max(selectionBox.startY, y)

    const newSelected = new Set<string>()
    fileElementsRef.current.forEach((element, path) => {
      const fileRect = element.getBoundingClientRect()
      const fileLeft = fileRect.left - rect.left + (contentRef.current?.scrollLeft || 0)
      const fileRight = fileLeft + fileRect.width
      const fileTop = fileRect.top - rect.top + (contentRef.current?.scrollTop || 0)
      const fileBottom = fileTop + fileRect.height

      // Check if rectangles overlap
      if (boxLeft < fileRight && boxRight > fileLeft && boxTop < fileBottom && boxBottom > fileTop) {
        newSelected.add(path)
      }
    })

    if (e.ctrlKey || e.metaKey) {
      setSelectedFiles(prev => new Set([...prev, ...newSelected]))
    } else {
      setSelectedFiles(newSelected)
    }
  }

  const handleContentMouseUp = () => {
    setIsSelecting(false)
    setSelectionBox(null)
  }

  // Internal file drag handlers (move/copy)
  const handleFileDragStart = (e: React.DragEvent, file: FileEntry) => {
    e.stopPropagation()

    // If dragging a non-selected file, select only that file
    if (!selectedFiles.has(file.path)) {
      setSelectedFiles(new Set([file.path]))
    }

    const draggedFiles = sortedFiles.filter(f => selectedFiles.has(f.path) || f.path === file.path)
    setDragState({ isDragging: true, files: draggedFiles, isCopy: e.ctrlKey })

    // Set drag data
    e.dataTransfer.effectAllowed = 'copyMove'
    e.dataTransfer.setData('text/plain', draggedFiles.map(f => f.path).join('\n'))

    // Create custom drag image
    const dragPreview = document.createElement('div')
    dragPreview.className = 'bg-primary text-primary-foreground px-2 py-1 rounded text-sm'
    dragPreview.textContent = `${draggedFiles.length} item${draggedFiles.length > 1 ? 's' : ''}`
    dragPreview.style.position = 'absolute'
    dragPreview.style.top = '-1000px'
    document.body.appendChild(dragPreview)
    e.dataTransfer.setDragImage(dragPreview, 0, 0)
    setTimeout(() => document.body.removeChild(dragPreview), 0)
  }

  const handleFileDrag = (e: React.DragEvent) => {
    // Update copy mode based on Ctrl key
    if (dragState.isDragging) {
      setDragState(prev => ({ ...prev, isCopy: e.ctrlKey }))
    }
  }

  const handleFileDragEnd = () => {
    setDragState({ isDragging: false, files: [], isCopy: false })
    setDropTarget(null)
  }

  const handleFolderDragOver = (e: React.DragEvent, folder: FileEntry) => {
    e.preventDefault()
    e.stopPropagation()

    if (!dragState.isDragging) return
    if (dragState.files.some(f => f.path === folder.path)) return // Can't drop on self

    e.dataTransfer.dropEffect = e.ctrlKey ? 'copy' : 'move'
    setDropTarget(folder.path)
  }

  const handleFolderDragLeave = (e: React.DragEvent) => {
    e.preventDefault()
    e.stopPropagation()
    setDropTarget(null)
  }

  const handleFolderDrop = async (e: React.DragEvent, folder: FileEntry) => {
    e.preventDefault()
    e.stopPropagation()
    setDropTarget(null)

    if (!dragState.isDragging || dragState.files.length === 0) return
    if (dragState.files.some(f => f.path === folder.path)) return

    const sources = dragState.files.map(f => f.path)
    const isCopy = e.ctrlKey

    try {
      if (isCopy) {
        await api.copy(sources, folder.path)
        const copiedPaths = sources.map(src => {
          const name = src.split('/').pop()!
          return `${folder.path}/${name}`
        })
        pushUndo({ type: 'copy', sources, destination: folder.path, copiedPaths })
      } else {
        const originalPaths = [...sources]
        await api.move(sources, folder.path)
        const movedPaths = sources.map(src => {
          const name = src.split('/').pop()!
          return `${folder.path}/${name}`
        })
        pushUndo({ type: 'move', sources: movedPaths, destination: folder.path, originalPaths })
      }
      loadDirectory()
    } catch (err) {
      setError(err instanceof Error ? err.message : `${isCopy ? 'Copy' : 'Move'} failed`)
    }

    setDragState({ isDragging: false, files: [], isCopy: false })
  }

  // Drop on background (current directory)
  const handleBackgroundDragOver = (e: React.DragEvent) => {
    e.preventDefault()
    if (dragState.isDragging) {
      e.dataTransfer.dropEffect = e.ctrlKey ? 'copy' : 'move'
    }
  }

  const pathParts = currentPath.split('/').filter(Boolean)

  // Calculate sizes based on zoom
  const iconSize = Math.round(20 * (zoom / 100))
  const gridIconSize = Math.round(48 * (zoom / 100))
  const fontSize = Math.round(14 * (zoom / 100))
  const gridItemSize = Math.round(100 * (zoom / 100))

  const registerFileElement = (path: string, element: HTMLElement | null) => {
    if (element) {
      fileElementsRef.current.set(path, element)
    } else {
      fileElementsRef.current.delete(path)
    }
  }

  const renderContextMenu = (file: FileEntry) => (
    <ContextMenuContent>
      {file.isDirectory ? (
        <>
          <ContextMenuItem onClick={() => navigateTo(file.path)}>
            Open
          </ContextMenuItem>
          {clipboard && (
            <ContextMenuItem onClick={() => handlePaste(file.path)}>
              <ClipboardPaste className="h-4 w-4 mr-2" />
              Paste here ({clipboard.files.length} items)
            </ContextMenuItem>
          )}
        </>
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
      {clipboard && (
        <ContextMenuItem onClick={() => handlePaste()}>
          <ClipboardPaste className="h-4 w-4 mr-2" />
          Paste ({clipboard.files.length} items)
        </ContextMenuItem>
      )}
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
        {sortedFiles.map(file => (
          <ContextMenu key={file.path}>
            <ContextMenuTrigger asChild>
              <tr
                ref={(el) => registerFileElement(file.path, el)}
                className={cn(
                  'file-item cursor-pointer border-b border-transparent',
                  selectedFiles.has(file.path) && 'selected',
                  dropTarget === file.path && 'bg-primary/20',
                  dragState.isDragging && dragState.files.some(f => f.path === file.path) && 'opacity-50'
                )}
                onClick={(e) => handleFileClick(file, e)}
                onDoubleClick={() => handleFileDoubleClick(file)}
                draggable
                onDragStart={(e) => handleFileDragStart(e, file)}
                onDrag={handleFileDrag}
                onDragEnd={handleFileDragEnd}
                onDragOver={file.isDirectory ? (e) => handleFolderDragOver(e, file) : undefined}
                onDragLeave={file.isDirectory ? handleFolderDragLeave : undefined}
                onDrop={file.isDirectory ? (e) => handleFolderDrop(e, file) : undefined}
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
      {sortedFiles.map(file => (
        <ContextMenu key={file.path}>
          <ContextMenuTrigger asChild>
            <div
              ref={(el) => registerFileElement(file.path, el)}
              className={cn(
                'file-item flex flex-col items-center p-2 rounded-lg cursor-pointer',
                selectedFiles.has(file.path) && 'selected',
                dropTarget === file.path && 'bg-primary/20',
                dragState.isDragging && dragState.files.some(f => f.path === file.path) && 'opacity-50'
              )}
              onClick={(e) => handleFileClick(file, e)}
              onDoubleClick={() => handleFileDoubleClick(file)}
              draggable
              onDragStart={(e) => handleFileDragStart(e, file)}
              onDrag={handleFileDrag}
              onDragEnd={handleFileDragEnd}
              onDragOver={file.isDirectory ? (e) => handleFolderDragOver(e, file) : undefined}
              onDragLeave={file.isDirectory ? handleFolderDragLeave : undefined}
              onDrop={file.isDirectory ? (e) => handleFolderDrop(e, file) : undefined}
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

  // Calculate selection box display coordinates
  const getSelectionBoxStyle = () => {
    if (!selectionBox) return {}
    const left = Math.min(selectionBox.startX, selectionBox.endX)
    const top = Math.min(selectionBox.startY, selectionBox.endY)
    const width = Math.abs(selectionBox.endX - selectionBox.startX)
    const height = Math.abs(selectionBox.endY - selectionBox.startY)
    return { left, top, width, height }
  }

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

          <div className="h-4 w-px bg-border mx-1" />

          <Button
            variant="ghost"
            size="icon"
            onClick={handleUndo}
            disabled={undoStack.length === 0}
            title="Undo (Ctrl+Z)"
          >
            <Undo2 className="h-4 w-4" />
          </Button>
          <Button
            variant="ghost"
            size="icon"
            onClick={handleRedo}
            disabled={redoStack.length === 0}
            title="Redo (Ctrl+Y)"
          >
            <Redo2 className="h-4 w-4" />
          </Button>

          <div className="h-4 w-px bg-border mx-1" />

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
                'flex-1 relative overflow-hidden',
                isExternalDrag && 'drop-zone-active border-2 border-dashed'
              )}
              onDragOver={(e) => {
                handleExternalDragOver(e)
                handleBackgroundDragOver(e)
              }}
              onDragLeave={handleExternalDragLeave}
              onDrop={handleExternalDrop}
            >
              {(loading || uploading) && (
                <div className="absolute inset-0 bg-background/80 flex items-center justify-center z-10">
                  <Loader2 className="h-8 w-8 animate-spin" />
                </div>
              )}

              {isExternalDrag && (
                <div className="absolute inset-0 flex items-center justify-center bg-primary/5 z-10 pointer-events-none">
                  <div className="text-lg font-medium">Drop files to upload</div>
                </div>
              )}

              <ScrollArea className="h-full">
                <div
                  ref={contentRef}
                  className="p-2 relative select-none"
                  onMouseDown={handleContentMouseDown}
                  onMouseMove={handleContentMouseMove}
                  onMouseUp={handleContentMouseUp}
                  onMouseLeave={handleContentMouseUp}
                >
                  {viewMode === 'list' ? renderListView() : renderGridView()}

                  {!loading && sortedFiles.length === 0 && (
                    <div className="text-center text-muted-foreground py-8">
                      This folder is empty
                    </div>
                  )}

                  {/* Selection box */}
                  {isSelecting && selectionBox && (
                    <div
                      className="absolute border border-primary bg-primary/10 pointer-events-none"
                      style={getSelectionBoxStyle()}
                    />
                  )}
                </div>
              </ScrollArea>
            </div>
          </ContextMenuTrigger>
          {renderBackgroundContextMenu()}
        </ContextMenu>

        <div className="flex items-center justify-between px-4 py-1 border-t text-xs text-muted-foreground">
          <span>{sortedFiles.length} items</span>
          {selectedFiles.size > 0 && (
            <span>{selectedFiles.size} selected</span>
          )}
          {clipboard && (
            <span>
              {clipboard.files.length} items in clipboard ({clipboard.operation})
            </span>
          )}
          {dragState.isDragging && (
            <span>
              {dragState.isCopy ? 'Copying' : 'Moving'} {dragState.files.length} items (hold Ctrl to copy)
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

import { useEffect, useState } from 'react'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { api } from '@/lib/api'
import type { FileProperties } from '@/lib/types'
import { formatBytes, formatDate } from '@/lib/utils'
import { FileIcon } from './FileIcon'

interface PropertiesDialogProps {
  path: string | null
  onClose: () => void
}

export function PropertiesDialog({ path, onClose }: PropertiesDialogProps) {
  const [properties, setProperties] = useState<FileProperties | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!path) return

    setLoading(true)
    setError(null)

    api.getProperties(path)
      .then(setProperties)
      .catch(err => setError(err.message))
      .finally(() => setLoading(false))
  }, [path])

  const formatPermissions = (mode: number): string => {
    const permissions = ['---', '--x', '-w-', '-wx', 'r--', 'r-x', 'rw-', 'rwx']
    const owner = permissions[(mode >> 6) & 7]
    const group = permissions[(mode >> 3) & 7]
    const others = permissions[mode & 7]
    return `${owner}${group}${others}`
  }

  return (
    <Dialog open={!!path} onOpenChange={() => onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Properties</DialogTitle>
        </DialogHeader>

        {loading && <div className="text-center py-4">Loading...</div>}

        {error && (
          <div className="text-red-500 text-center py-4">{error}</div>
        )}

        {properties && (
          <div className="space-y-4">
            <div className="flex items-center gap-3">
              <FileIcon
                name={properties.name}
                isDirectory={properties.isDirectory}
                className="h-12 w-12"
              />
              <div>
                <div className="font-medium text-lg">{properties.name}</div>
                <div className="text-sm text-muted-foreground">
                  {properties.isDirectory ? 'Folder' : 'File'}
                </div>
              </div>
            </div>

            <div className="border rounded-lg p-4 space-y-2 text-sm">
              <div className="flex justify-between">
                <span className="text-muted-foreground">Location</span>
                <span className="font-mono text-xs">{properties.path}</span>
              </div>

              {!properties.isDirectory && (
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Size</span>
                  <span>{formatBytes(properties.size)}</span>
                </div>
              )}

              <div className="flex justify-between">
                <span className="text-muted-foreground">Modified</span>
                <span>{formatDate(properties.mtime)}</span>
              </div>

              <div className="flex justify-between">
                <span className="text-muted-foreground">Accessed</span>
                <span>{formatDate(properties.atime)}</span>
              </div>

              <div className="flex justify-between">
                <span className="text-muted-foreground">Created</span>
                <span>{formatDate(properties.ctime)}</span>
              </div>

              <div className="flex justify-between">
                <span className="text-muted-foreground">Permissions</span>
                <span className="font-mono">{formatPermissions(properties.mode)}</span>
              </div>

              <div className="flex justify-between">
                <span className="text-muted-foreground">Owner ID</span>
                <span>{properties.uid}</span>
              </div>

              <div className="flex justify-between">
                <span className="text-muted-foreground">Group ID</span>
                <span>{properties.gid}</span>
              </div>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  )
}

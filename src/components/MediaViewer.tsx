import { useEffect, useState } from 'react'
import { api } from '@/lib/api'
import { isImageFile, isVideoFile, isAudioFile } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import { X, Loader2 } from 'lucide-react'

interface MediaViewerProps {
  path: string
  name: string
  onClose: () => void
}

export function MediaViewer({ path, name, onClose }: MediaViewerProps) {
  const [blobUrl, setBlobUrl] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const isImage = isImageFile(name)
  const isVideo = isVideoFile(name)
  const isAudio = isAudioFile(name)

  useEffect(() => {
    api.downloadFile(path)
      .then(blob => {
        const url = URL.createObjectURL(blob)
        setBlobUrl(url)
      })
      .catch(err => setError(err.message))
      .finally(() => setLoading(false))

    return () => {
      if (blobUrl) {
        URL.revokeObjectURL(blobUrl)
      }
    }
  }, [path])

  if (error) {
    return (
      <div className="h-full flex flex-col bg-background">
        <div className="flex items-center justify-between p-2 border-b">
          <span className="font-medium">{name}</span>
          <Button variant="ghost" size="icon" onClick={onClose}>
            <X className="h-4 w-4" />
          </Button>
        </div>
        <div className="flex-1 flex items-center justify-center text-destructive">
          {error}
        </div>
      </div>
    )
  }

  return (
    <div className="h-full flex flex-col bg-black">
      <div className="flex items-center justify-between p-2 border-b bg-background">
        <span className="font-medium">{name}</span>
        <Button variant="ghost" size="icon" onClick={onClose}>
          <X className="h-4 w-4" />
        </Button>
      </div>

      <div className="flex-1 flex items-center justify-center overflow-auto p-4">
        {loading ? (
          <Loader2 className="h-8 w-8 animate-spin text-white" />
        ) : blobUrl ? (
          <>
            {isImage && (
              <img
                src={blobUrl}
                alt={name}
                className="max-w-full max-h-full object-contain"
              />
            )}
            {isVideo && (
              <video
                src={blobUrl}
                controls
                autoPlay
                className="max-w-full max-h-full"
              >
                Your browser does not support video playback.
              </video>
            )}
            {isAudio && (
              <div className="w-full max-w-md p-8 bg-background rounded-lg">
                <div className="text-center mb-4 font-medium">{name}</div>
                <audio src={blobUrl} controls autoPlay className="w-full">
                  Your browser does not support audio playback.
                </audio>
              </div>
            )}
          </>
        ) : null}
      </div>
    </div>
  )
}

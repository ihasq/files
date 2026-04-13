import { useEffect, useState } from 'react'
import { api } from '@/lib/api'
import { isImageFile, isVideoFile, isAudioFile } from '@/lib/utils'
import { Loader2 } from 'lucide-react'

interface MediaViewerProps {
  path: string
  name: string
}

export function MediaViewer({ path, name }: MediaViewerProps) {
  const [mediaUrl, setMediaUrl] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const isImage = isImageFile(name)
  const isVideo = isVideoFile(name)
  const isAudio = isAudioFile(name)

  useEffect(() => {
    const loadMedia = async () => {
      try {
        if (isVideo || isAudio) {
          // Use streaming for video/audio
          const token = await api.getStreamToken(path)
          setMediaUrl(api.getStreamUrl(token))
        } else {
          // Download images fully (they're usually small)
          const blob = await api.downloadFile(path)
          setMediaUrl(URL.createObjectURL(blob))
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to load media')
      } finally {
        setLoading(false)
      }
    }

    loadMedia()

    return () => {
      // Only revoke blob URLs (not stream URLs)
      if (mediaUrl && mediaUrl.startsWith('blob:')) {
        URL.revokeObjectURL(mediaUrl)
      }
    }
  }, [path, isVideo, isAudio])

  if (error) {
    return (
      <div className="h-full flex items-center justify-center bg-black text-red-400">
        {error}
      </div>
    )
  }

  if (loading) {
    return (
      <div className="h-full flex items-center justify-center bg-black">
        <Loader2 className="h-8 w-8 animate-spin text-white" />
      </div>
    )
  }

  return (
    <div className="h-full flex items-center justify-center bg-black overflow-auto p-4">
      {mediaUrl && (
        <>
          {isImage && (
            <img
              src={mediaUrl}
              alt={name}
              className="max-w-full max-h-full object-contain"
            />
          )}
          {isVideo && (
            <video
              src={mediaUrl}
              controls
              autoPlay
              className="max-w-full max-h-full"
            >
              Your browser does not support video playback.
            </video>
          )}
          {isAudio && (
            <div className="w-full max-w-md p-8 bg-zinc-900 rounded-lg">
              <div className="text-center mb-4 font-medium text-white">{name}</div>
              <audio src={mediaUrl} controls autoPlay className="w-full">
                Your browser does not support audio playback.
              </audio>
            </div>
          )}
        </>
      )}
    </div>
  )
}

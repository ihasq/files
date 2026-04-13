import { useEffect, useState, useRef, useCallback } from 'react'
import Editor from '@monaco-editor/react'
import { api } from '@/lib/api'
import { getMonacoLanguage } from '@/lib/utils'
import { Loader2 } from 'lucide-react'

interface EditorWindowProps {
  path: string
  name: string
}

const AUTO_SAVE_DELAY = 2000

export function EditorWindow({ path, name }: EditorWindowProps) {
  const [content, setContent] = useState<string>('')
  const [originalContent, setOriginalContent] = useState<string>('')
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const editorRef = useRef<unknown>(null)
  const autoSaveTimeoutRef = useRef<number | null>(null)

  const isDirty = content !== originalContent
  const language = getMonacoLanguage(name)

  const save = useCallback(async () => {
    if (content === originalContent) return

    setSaving(true)
    try {
      await api.write(path, content)
      setOriginalContent(content)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save')
    } finally {
      setSaving(false)
    }
  }, [content, originalContent, path])

  useEffect(() => {
    api.read(path)
      .then(data => {
        setContent(data)
        setOriginalContent(data)
      })
      .catch(err => setError(err.message))
      .finally(() => setLoading(false))
  }, [path])

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key === 's') {
        e.preventDefault()
        save()
      }
    }

    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [save])

  useEffect(() => {
    if (!isDirty) return

    if (autoSaveTimeoutRef.current) {
      clearTimeout(autoSaveTimeoutRef.current)
    }

    autoSaveTimeoutRef.current = window.setTimeout(() => {
      save()
    }, AUTO_SAVE_DELAY)

    return () => {
      if (autoSaveTimeoutRef.current) {
        clearTimeout(autoSaveTimeoutRef.current)
      }
    }
  }, [content, isDirty, save])

  useEffect(() => {
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      if (isDirty) {
        e.preventDefault()
        e.returnValue = ''
      }
    }

    window.addEventListener('beforeunload', handleBeforeUnload)
    return () => window.removeEventListener('beforeunload', handleBeforeUnload)
  }, [isDirty])

  if (error) {
    return (
      <div className="h-full flex items-center justify-center bg-[#1e1e1e] text-red-400">
        {error}
      </div>
    )
  }

  if (loading) {
    return (
      <div className="h-full flex items-center justify-center bg-[#1e1e1e]">
        <Loader2 className="h-8 w-8 animate-spin text-white" />
      </div>
    )
  }

  return (
    <div className="h-full w-full relative">
      <Editor
        height="100%"
        language={language}
        value={content}
        onChange={value => setContent(value || '')}
        onMount={editor => { editorRef.current = editor }}
        theme="vs-dark"
        options={{
          minimap: { enabled: false },
          fontSize: 14,
          lineNumbers: 'on',
          wordWrap: 'on',
          automaticLayout: true,
          scrollBeyondLastLine: false,
          padding: { top: 8 },
        }}
      />
      {saving && (
        <div className="absolute top-2 right-4 text-xs text-gray-400 flex items-center gap-1">
          <Loader2 className="h-3 w-3 animate-spin" />
          Saving...
        </div>
      )}
    </div>
  )
}

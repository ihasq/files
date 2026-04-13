import { useEffect, useState, useRef } from 'react'
import Editor from '@monaco-editor/react'
import { api } from '@/lib/api'
import { getMonacoLanguage } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import { Save, X, Loader2 } from 'lucide-react'

interface EditorWindowProps {
  path: string
  name: string
  onClose: () => void
}

export function EditorWindow({ path, name, onClose }: EditorWindowProps) {
  const [content, setContent] = useState<string>('')
  const [originalContent, setOriginalContent] = useState<string>('')
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const editorRef = useRef<unknown>(null)

  const isDirty = content !== originalContent
  const language = getMonacoLanguage(name)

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
        handleSave()
      }
    }

    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [content])

  const handleSave = async () => {
    if (!isDirty) return

    setSaving(true)
    try {
      await api.write(path, content)
      setOriginalContent(content)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save')
    } finally {
      setSaving(false)
    }
  }

  const handleClose = () => {
    if (isDirty) {
      if (!confirm('You have unsaved changes. Are you sure you want to close?')) {
        return
      }
    }
    onClose()
  }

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
    <div className="h-full flex flex-col bg-background">
      <div className="flex items-center justify-between p-2 border-b">
        <div className="flex items-center gap-2">
          <span className="font-medium">
            {name}
            {isDirty && <span className="text-muted-foreground"> (modified)</span>}
          </span>
        </div>
        <div className="flex items-center gap-1">
          <Button
            variant="ghost"
            size="sm"
            onClick={handleSave}
            disabled={!isDirty || saving}
          >
            {saving ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Save className="h-4 w-4" />
            )}
            <span className="ml-1">Save</span>
          </Button>
          <Button variant="ghost" size="icon" onClick={handleClose}>
            <X className="h-4 w-4" />
          </Button>
        </div>
      </div>

      <div className="flex-1">
        {loading ? (
          <div className="h-full flex items-center justify-center">
            <Loader2 className="h-8 w-8 animate-spin" />
          </div>
        ) : (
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
            }}
          />
        )}
      </div>
    </div>
  )
}

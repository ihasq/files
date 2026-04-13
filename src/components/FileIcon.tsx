import React from 'react'
import {
  File,
  Folder,
  FileText,
  FileCode,
  FileJson,
  Image,
  Film,
  Music,
  FileArchive,
  FileSpreadsheet,
  Terminal,
} from 'lucide-react'
import { getFileExtension } from '@/lib/utils'

interface FileIconProps {
  name: string
  isDirectory: boolean
  className?: string
  style?: React.CSSProperties
}

export function FileIcon({ name, isDirectory, className = 'h-5 w-5', style }: FileIconProps) {
  const iconProps = { className, style }

  if (isDirectory) {
    return <Folder {...iconProps} className={`${className} text-yellow-500`} />
  }

  const ext = getFileExtension(name)

  const iconMap: Record<string, JSX.Element> = {
    // Code files
    js: <FileCode {...iconProps} className={`${className} text-yellow-400`} />,
    jsx: <FileCode {...iconProps} className={`${className} text-yellow-400`} />,
    ts: <FileCode {...iconProps} className={`${className} text-blue-500`} />,
    tsx: <FileCode {...iconProps} className={`${className} text-blue-500`} />,
    py: <FileCode {...iconProps} className={`${className} text-green-500`} />,
    rb: <FileCode {...iconProps} className={`${className} text-red-500`} />,
    go: <FileCode {...iconProps} className={`${className} text-cyan-500`} />,
    rs: <FileCode {...iconProps} className={`${className} text-orange-500`} />,
    java: <FileCode {...iconProps} className={`${className} text-red-400`} />,
    c: <FileCode {...iconProps} className={`${className} text-blue-400`} />,
    cpp: <FileCode {...iconProps} className={`${className} text-blue-400`} />,
    h: <FileCode {...iconProps} className={`${className} text-purple-400`} />,
    hpp: <FileCode {...iconProps} className={`${className} text-purple-400`} />,
    php: <FileCode {...iconProps} className={`${className} text-indigo-400`} />,
    // Web files
    html: <FileCode {...iconProps} className={`${className} text-orange-500`} />,
    css: <FileCode {...iconProps} className={`${className} text-blue-400`} />,
    scss: <FileCode {...iconProps} className={`${className} text-pink-400`} />,
    // Config/Data
    json: <FileJson {...iconProps} className={`${className} text-yellow-500`} />,
    yaml: <FileText {...iconProps} className={`${className} text-red-400`} />,
    yml: <FileText {...iconProps} className={`${className} text-red-400`} />,
    toml: <FileText {...iconProps} className={`${className} text-gray-500`} />,
    xml: <FileText {...iconProps} className={`${className} text-orange-400`} />,
    // Shell
    sh: <Terminal {...iconProps} className={`${className} text-green-400`} />,
    bash: <Terminal {...iconProps} className={`${className} text-green-400`} />,
    zsh: <Terminal {...iconProps} className={`${className} text-green-400`} />,
    // Documents
    md: <FileText {...iconProps} className={`${className} text-blue-300`} />,
    txt: <FileText {...iconProps} className={`${className} text-gray-400`} />,
    // Images
    png: <Image {...iconProps} className={`${className} text-purple-500`} />,
    jpg: <Image {...iconProps} className={`${className} text-purple-500`} />,
    jpeg: <Image {...iconProps} className={`${className} text-purple-500`} />,
    gif: <Image {...iconProps} className={`${className} text-purple-500`} />,
    svg: <Image {...iconProps} className={`${className} text-orange-400`} />,
    webp: <Image {...iconProps} className={`${className} text-purple-500`} />,
    ico: <Image {...iconProps} className={`${className} text-purple-500`} />,
    // Video
    mp4: <Film {...iconProps} className={`${className} text-pink-500`} />,
    webm: <Film {...iconProps} className={`${className} text-pink-500`} />,
    mov: <Film {...iconProps} className={`${className} text-pink-500`} />,
    avi: <Film {...iconProps} className={`${className} text-pink-500`} />,
    mkv: <Film {...iconProps} className={`${className} text-pink-500`} />,
    // Audio
    mp3: <Music {...iconProps} className={`${className} text-green-500`} />,
    wav: <Music {...iconProps} className={`${className} text-green-500`} />,
    flac: <Music {...iconProps} className={`${className} text-green-500`} />,
    aac: <Music {...iconProps} className={`${className} text-green-500`} />,
    m4a: <Music {...iconProps} className={`${className} text-green-500`} />,
    ogg: <Music {...iconProps} className={`${className} text-green-500`} />,
    // Archives
    zip: <FileArchive {...iconProps} className={`${className} text-yellow-600`} />,
    tar: <FileArchive {...iconProps} className={`${className} text-yellow-600`} />,
    gz: <FileArchive {...iconProps} className={`${className} text-yellow-600`} />,
    rar: <FileArchive {...iconProps} className={`${className} text-yellow-600`} />,
    '7z': <FileArchive {...iconProps} className={`${className} text-yellow-600`} />,
    // Spreadsheets
    csv: <FileSpreadsheet {...iconProps} className={`${className} text-green-600`} />,
    xls: <FileSpreadsheet {...iconProps} className={`${className} text-green-600`} />,
    xlsx: <FileSpreadsheet {...iconProps} className={`${className} text-green-600`} />,
  }

  return iconMap[ext] || <File {...iconProps} className={`${className} text-gray-400`} />
}

export interface FileEntry {
  name: string
  path: string
  isDirectory: boolean
  size: number
  mtime: number
  mode: number
}

export interface FileProperties extends FileEntry {
  atime: number
  ctime: number
  uid: number
  gid: number
}

export interface ClipboardState {
  files: FileEntry[]
  operation: 'copy' | 'cut'
}

export interface ApiResponse<T> {
  success: boolean
  data?: T
  error?: string
}

export interface ListResponse {
  files: FileEntry[]
  path: string
}

export interface KeyExchangeResponse {
  serverPublicKey: string
}

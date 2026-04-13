import { CryptoSession, type EncryptedData } from './crypto'
import type { FileEntry, FileProperties, ListResponse, ApiResponse, KeyExchangeResponse } from './types'

class ApiClient {
  private crypto: CryptoSession
  private baseUrl: string = ''

  constructor() {
    this.crypto = new CryptoSession()
  }

  async initialize(): Promise<void> {
    const response = await fetch('/api/handshake', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Accept-Encoding': 'gzip',
      },
      body: JSON.stringify({ clientPublicKey: this.crypto.getPublicKey() }),
    })

    const data: ApiResponse<KeyExchangeResponse> = await response.json()
    if (!data.success || !data.data) {
      throw new Error(data.error || 'Handshake failed')
    }

    this.crypto.setServerPublicKey(data.data.serverPublicKey)
  }

  private async encryptedRequest<T>(
    endpoint: string,
    method: string,
    body?: object
  ): Promise<ApiResponse<T>> {
    if (!this.crypto.isEstablished()) {
      await this.initialize()
    }

    const payload = body ? this.crypto.encryptString(JSON.stringify(body)) : undefined

    const response = await fetch(endpoint, {
      method,
      headers: {
        'Content-Type': 'application/json',
        'Accept-Encoding': 'gzip',
        'X-Encrypted': 'true',
      },
      body: payload ? JSON.stringify(payload) : undefined,
    })

    const encryptedResponse: EncryptedData = await response.json()
    const decrypted = this.crypto.decryptString(encryptedResponse)

    if (!decrypted) {
      throw new Error('Failed to decrypt response')
    }

    return JSON.parse(decrypted)
  }

  async list(path: string): Promise<ListResponse> {
    const result = await this.encryptedRequest<ListResponse>('/api/list', 'POST', { path })
    if (!result.success || !result.data) {
      throw new Error(result.error || 'Failed to list directory')
    }
    return result.data
  }

  async read(path: string): Promise<string> {
    const result = await this.encryptedRequest<{ content: string }>('/api/read', 'POST', { path })
    if (!result.success || !result.data) {
      throw new Error(result.error || 'Failed to read file')
    }
    return result.data.content
  }

  async write(path: string, content: string): Promise<void> {
    const result = await this.encryptedRequest('/api/write', 'POST', { path, content })
    if (!result.success) {
      throw new Error(result.error || 'Failed to write file')
    }
  }

  async delete(paths: string[]): Promise<void> {
    const result = await this.encryptedRequest('/api/delete', 'POST', { paths })
    if (!result.success) {
      throw new Error(result.error || 'Failed to delete')
    }
  }

  async copy(sources: string[], destination: string): Promise<void> {
    const result = await this.encryptedRequest('/api/copy', 'POST', { sources, destination })
    if (!result.success) {
      throw new Error(result.error || 'Failed to copy')
    }
  }

  async move(sources: string[], destination: string): Promise<void> {
    const result = await this.encryptedRequest('/api/move', 'POST', { sources, destination })
    if (!result.success) {
      throw new Error(result.error || 'Failed to move')
    }
  }

  async createFolder(path: string): Promise<void> {
    const result = await this.encryptedRequest('/api/mkdir', 'POST', { path })
    if (!result.success) {
      throw new Error(result.error || 'Failed to create folder')
    }
  }

  async rename(oldPath: string, newPath: string): Promise<void> {
    const result = await this.encryptedRequest('/api/rename', 'POST', { oldPath, newPath })
    if (!result.success) {
      throw new Error(result.error || 'Failed to rename')
    }
  }

  async getProperties(path: string): Promise<FileProperties> {
    const result = await this.encryptedRequest<FileProperties>('/api/properties', 'POST', { path })
    if (!result.success || !result.data) {
      throw new Error(result.error || 'Failed to get properties')
    }
    return result.data
  }

  async uploadFile(path: string, file: File, onProgress?: (progress: number) => void): Promise<void> {
    if (!this.crypto.isEstablished()) {
      await this.initialize()
    }

    const arrayBuffer = await file.arrayBuffer()
    const data = new Uint8Array(arrayBuffer)
    const encrypted = this.crypto.encrypt(data)
    const metadata = this.crypto.encryptString(JSON.stringify({ path, filename: file.name }))

    const response = await fetch('/api/upload', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Accept-Encoding': 'gzip',
        'X-Encrypted': 'true',
        'X-Metadata': JSON.stringify(metadata),
      },
      body: JSON.stringify(encrypted),
    })

    const encryptedResponse: EncryptedData = await response.json()
    const decrypted = this.crypto.decryptString(encryptedResponse)

    if (!decrypted) {
      throw new Error('Failed to decrypt response')
    }

    const result: ApiResponse<void> = JSON.parse(decrypted)
    if (!result.success) {
      throw new Error(result.error || 'Upload failed')
    }
  }

  async downloadFile(path: string): Promise<Blob> {
    if (!this.crypto.isEstablished()) {
      await this.initialize()
    }

    const metadata = this.crypto.encryptString(JSON.stringify({ path }))

    const response = await fetch('/api/download', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Accept-Encoding': 'gzip',
        'X-Encrypted': 'true',
      },
      body: JSON.stringify(metadata),
    })

    const encryptedResponse: EncryptedData = await response.json()
    const decrypted = this.crypto.decrypt(encryptedResponse)

    if (!decrypted) {
      throw new Error('Failed to decrypt file')
    }

    return new Blob([decrypted])
  }

  async getStreamToken(path: string): Promise<string> {
    const result = await this.encryptedRequest<{ token: string }>('/api/stream-token', 'POST', { path })
    if (!result.success || !result.data) {
      throw new Error(result.error || 'Failed to get stream token')
    }
    return result.data.token
  }

  getStreamUrl(token: string): string {
    return `/stream/${token}`
  }
}

export const api = new ApiClient()

import http from 'http'
import fs from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'
import { createReadStream, statSync, readdirSync } from 'fs'
import { promisify } from 'util'
import { gzip, gunzip } from 'zlib'
import nacl from 'tweetnacl'
import tweetnaclUtil from 'tweetnacl-util'
const { encodeBase64, decodeBase64 } = tweetnaclUtil

const __filename = fileURLToPath(import.meta.url)
const __dirname = path.dirname(__filename)

const gzipAsync = promisify(gzip)
const gunzipAsync = promisify(gunzip)

const readFile = promisify(fs.readFile)
const writeFile = promisify(fs.writeFile)
const unlink = promisify(fs.unlink)
const mkdir = promisify(fs.mkdir)
const rename = promisify(fs.rename)
const stat = promisify(fs.stat)
const readdir = promisify(fs.readdir)
const copyFile = promisify(fs.copyFile)
const rm = promisify(fs.rm)

interface EncryptedData {
  nonce: string
  ciphertext: string
}

interface ClientSession {
  sharedKey: Uint8Array
  lastAccess: number
}

const sessions = new Map<string, ClientSession>()
const serverKeyPair = nacl.box.keyPair()

interface StreamToken {
  path: string
  expires: number
}
const streamTokens = new Map<string, StreamToken>()

function computeSharedKey(clientPublicKey: Uint8Array): Uint8Array {
  return nacl.box.before(clientPublicKey, serverKeyPair.secretKey)
}

function encrypt(data: Uint8Array, sharedKey: Uint8Array): EncryptedData {
  const nonce = nacl.randomBytes(nacl.secretbox.nonceLength)
  const ciphertext = nacl.secretbox(data, nonce, sharedKey)
  return {
    nonce: encodeBase64(nonce),
    ciphertext: encodeBase64(ciphertext),
  }
}

function decrypt(encryptedData: EncryptedData, sharedKey: Uint8Array): Uint8Array | null {
  const nonce = decodeBase64(encryptedData.nonce)
  const ciphertext = decodeBase64(encryptedData.ciphertext)
  return nacl.secretbox.open(ciphertext, nonce, sharedKey)
}

function encryptString(text: string, sharedKey: Uint8Array): EncryptedData {
  const data = new TextEncoder().encode(text)
  return encrypt(data, sharedKey)
}

function decryptString(encryptedData: EncryptedData, sharedKey: Uint8Array): string | null {
  const decrypted = decrypt(encryptedData, sharedKey)
  if (!decrypted) return null
  return new TextDecoder().decode(decrypted)
}

async function parseBody(req: http.IncomingMessage): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = []
    req.on('data', chunk => chunks.push(chunk))
    req.on('end', () => resolve(Buffer.concat(chunks)))
    req.on('error', reject)
  })
}

async function sendResponse(
  res: http.ServerResponse,
  data: unknown,
  sharedKey?: Uint8Array
): Promise<void> {
  let body: string

  if (sharedKey) {
    const encrypted = encryptString(JSON.stringify(data), sharedKey)
    body = JSON.stringify(encrypted)
  } else {
    body = JSON.stringify(data)
  }

  const compressed = await gzipAsync(body)

  res.setHeader('Content-Type', 'application/json')
  res.setHeader('Content-Encoding', 'gzip')
  res.end(compressed)
}

async function sendBinaryResponse(
  res: http.ServerResponse,
  data: Uint8Array,
  sharedKey: Uint8Array
): Promise<void> {
  const encrypted = encrypt(data, sharedKey)
  const body = JSON.stringify(encrypted)
  const compressed = await gzipAsync(body)

  res.setHeader('Content-Type', 'application/json')
  res.setHeader('Content-Encoding', 'gzip')
  res.end(compressed)
}

function getSession(clientPublicKey: string): ClientSession | null {
  return sessions.get(clientPublicKey) || null
}

function normalizePath(requestedPath: string): string {
  // Convert forward slashes to platform-specific separator
  const platformPath = requestedPath.replace(/\//g, path.sep)
  const normalized = path.normalize(platformPath)

  // Security check: prevent path traversal
  if (normalized.includes('..')) {
    throw new Error('Invalid path')
  }

  // Handle root path
  if (requestedPath === '/' || requestedPath === '') {
    return process.platform === 'win32' ? process.cwd().split(path.sep)[0] + path.sep : '/'
  }

  return normalized
}

// Convert platform path to URL-friendly path (always forward slashes)
function toUrlPath(platformPath: string): string {
  if (process.platform === 'win32') {
    return platformPath.replace(/\\/g, '/')
  }
  return platformPath
}

async function copyRecursive(src: string, dest: string): Promise<void> {
  const stats = await stat(src)

  if (stats.isDirectory()) {
    await mkdir(dest, { recursive: true })
    const entries = await readdir(src)
    for (const entry of entries) {
      await copyRecursive(path.join(src, entry), path.join(dest, entry))
    }
  } else {
    await copyFile(src, dest)
  }
}

async function handleRequest(
  req: http.IncomingMessage,
  res: http.ServerResponse
): Promise<void> {
  const url = new URL(req.url || '/', `http://${req.headers.host}`)

  res.setHeader('Access-Control-Allow-Origin', '*')
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS')
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, X-Encrypted, X-Metadata, Accept-Encoding')

  if (req.method === 'OPTIONS') {
    res.statusCode = 204
    res.end()
    return
  }

  try {
    if (url.pathname === '/api/handshake' && req.method === 'POST') {
      const body = await parseBody(req)
      const { clientPublicKey } = JSON.parse(body.toString())

      const publicKeyBytes = decodeBase64(clientPublicKey)
      const sharedKey = computeSharedKey(publicKeyBytes)

      sessions.set(clientPublicKey, {
        sharedKey,
        lastAccess: Date.now(),
      })

      await sendResponse(res, {
        success: true,
        data: {
          serverPublicKey: encodeBase64(serverKeyPair.publicKey),
        },
      })
      return
    }

    const isEncrypted = req.headers['x-encrypted'] === 'true'

    if (!isEncrypted && url.pathname.startsWith('/api/')) {
      res.statusCode = 400
      await sendResponse(res, { success: false, error: 'Encryption required' })
      return
    }

    if (url.pathname.startsWith('/api/')) {
      const body = await parseBody(req)
      const encryptedData: EncryptedData = JSON.parse(body.toString())

      let session: ClientSession | null = null
      for (const [, s] of sessions) {
        const decrypted = decryptString(encryptedData, s.sharedKey)
        if (decrypted !== null) {
          session = s
          break
        }
      }

      if (!session) {
        res.statusCode = 401
        await sendResponse(res, { success: false, error: 'Session expired' })
        return
      }

      session.lastAccess = Date.now()

      if (url.pathname === '/api/list') {
        const decrypted = decryptString(encryptedData, session.sharedKey)!
        const { path: requestedPath } = JSON.parse(decrypted)
        const normalizedPath = normalizePath(requestedPath || '/')

        const entries = await readdir(normalizedPath, { withFileTypes: true })
        const files = await Promise.all(
          entries.map(async entry => {
            const fullPath = path.join(normalizedPath, entry.name)
            const stats = await stat(fullPath)
            return {
              name: entry.name,
              path: toUrlPath(fullPath),
              isDirectory: entry.isDirectory(),
              size: stats.size,
              mtime: stats.mtimeMs,
              mode: stats.mode,
            }
          })
        )

        await sendResponse(res, { success: true, data: { files, path: toUrlPath(normalizedPath) } }, session.sharedKey)
        return
      }

      if (url.pathname === '/api/read') {
        const decrypted = decryptString(encryptedData, session.sharedKey)!
        const { path: requestedPath } = JSON.parse(decrypted)
        const normalizedPath = normalizePath(requestedPath)

        const content = await readFile(normalizedPath, 'utf-8')
        await sendResponse(res, { success: true, data: { content } }, session.sharedKey)
        return
      }

      if (url.pathname === '/api/write') {
        const decrypted = decryptString(encryptedData, session.sharedKey)!
        const { path: requestedPath, content } = JSON.parse(decrypted)
        const normalizedPath = normalizePath(requestedPath)

        await writeFile(normalizedPath, content, 'utf-8')
        await sendResponse(res, { success: true }, session.sharedKey)
        return
      }

      if (url.pathname === '/api/delete') {
        const decrypted = decryptString(encryptedData, session.sharedKey)!
        const { paths } = JSON.parse(decrypted)

        for (const p of paths) {
          const normalizedPath = normalizePath(p)
          const stats = await stat(normalizedPath)
          if (stats.isDirectory()) {
            await rm(normalizedPath, { recursive: true })
          } else {
            await unlink(normalizedPath)
          }
        }

        await sendResponse(res, { success: true }, session.sharedKey)
        return
      }

      if (url.pathname === '/api/copy') {
        const decrypted = decryptString(encryptedData, session.sharedKey)!
        const { sources, destination } = JSON.parse(decrypted)
        const destPath = normalizePath(destination)

        for (const src of sources) {
          const srcPath = normalizePath(src)
          const srcName = path.basename(srcPath)
          const destFullPath = path.join(destPath, srcName)
          await copyRecursive(srcPath, destFullPath)
        }

        await sendResponse(res, { success: true }, session.sharedKey)
        return
      }

      if (url.pathname === '/api/move') {
        const decrypted = decryptString(encryptedData, session.sharedKey)!
        const { sources, destination } = JSON.parse(decrypted)
        const destPath = normalizePath(destination)

        for (const src of sources) {
          const srcPath = normalizePath(src)
          const srcName = path.basename(srcPath)
          const destFullPath = path.join(destPath, srcName)
          await rename(srcPath, destFullPath)
        }

        await sendResponse(res, { success: true }, session.sharedKey)
        return
      }

      if (url.pathname === '/api/mkdir') {
        const decrypted = decryptString(encryptedData, session.sharedKey)!
        const { path: requestedPath } = JSON.parse(decrypted)
        const normalizedPath = normalizePath(requestedPath)

        await mkdir(normalizedPath, { recursive: true })
        await sendResponse(res, { success: true }, session.sharedKey)
        return
      }

      if (url.pathname === '/api/rename') {
        const decrypted = decryptString(encryptedData, session.sharedKey)!
        const { oldPath, newPath } = JSON.parse(decrypted)

        await rename(normalizePath(oldPath), normalizePath(newPath))
        await sendResponse(res, { success: true }, session.sharedKey)
        return
      }

      if (url.pathname === '/api/properties') {
        const decrypted = decryptString(encryptedData, session.sharedKey)!
        const { path: requestedPath } = JSON.parse(decrypted)
        const normalizedPath = normalizePath(requestedPath)

        const stats = await stat(normalizedPath)
        await sendResponse(
          res,
          {
            success: true,
            data: {
              name: path.basename(normalizedPath),
              path: toUrlPath(normalizedPath),
              isDirectory: stats.isDirectory(),
              size: stats.size,
              mtime: stats.mtimeMs,
              atime: stats.atimeMs,
              ctime: stats.ctimeMs,
              mode: stats.mode,
              uid: stats.uid,
              gid: stats.gid,
            },
          },
          session.sharedKey
        )
        return
      }

      if (url.pathname === '/api/upload') {
        const metadataHeader = req.headers['x-metadata']
        if (!metadataHeader) {
          await sendResponse(res, { success: false, error: 'Missing metadata' }, session.sharedKey)
          return
        }

        const metadataEncrypted: EncryptedData = JSON.parse(metadataHeader as string)
        const metadataStr = decryptString(metadataEncrypted, session.sharedKey)
        if (!metadataStr) {
          await sendResponse(res, { success: false, error: 'Invalid metadata' }, session.sharedKey)
          return
        }

        const { path: destPath, filename } = JSON.parse(metadataStr)
        const normalizedPath = normalizePath(destPath)
        const fullPath = path.join(normalizedPath, filename)

        const fileData = decrypt(encryptedData, session.sharedKey)
        if (!fileData) {
          await sendResponse(res, { success: false, error: 'Failed to decrypt file' }, session.sharedKey)
          return
        }

        await writeFile(fullPath, Buffer.from(fileData))
        await sendResponse(res, { success: true }, session.sharedKey)
        return
      }

      if (url.pathname === '/api/download') {
        const decrypted = decryptString(encryptedData, session.sharedKey)!
        const { path: requestedPath } = JSON.parse(decrypted)
        const normalizedPath = normalizePath(requestedPath)

        const fileData = await readFile(normalizedPath)
        await sendBinaryResponse(res, new Uint8Array(fileData), session.sharedKey)
        return
      }

      // Generate streaming token for video playback
      if (url.pathname === '/api/stream-token') {
        const decrypted = decryptString(encryptedData, session.sharedKey)!
        const { path: requestedPath } = JSON.parse(decrypted)
        const normalizedPath = normalizePath(requestedPath)

        // Create a time-limited token
        const tokenData = {
          path: normalizedPath,
          expires: Date.now() + 3600000, // 1 hour
        }
        const token = encodeBase64(new TextEncoder().encode(JSON.stringify(tokenData)))

        streamTokens.set(token, tokenData)

        await sendResponse(res, { success: true, data: { token } }, session.sharedKey)
        return
      }

      res.statusCode = 404
      await sendResponse(res, { success: false, error: 'Not found' }, session.sharedKey)
      return
    }

    // Handle video streaming with token
    if (url.pathname.startsWith('/stream/')) {
      const token = url.pathname.slice(8) // Remove '/stream/'
      const tokenData = streamTokens.get(token)

      if (!tokenData || Date.now() > tokenData.expires) {
        if (tokenData) streamTokens.delete(token)
        res.statusCode = 401
        res.end('Token expired or invalid')
        return
      }

      const filePath = tokenData.path
      const fileStat = await stat(filePath)
      const fileSize = fileStat.size
      const ext = path.extname(filePath).toLowerCase()

      const mediaMimeTypes: Record<string, string> = {
        '.mp4': 'video/mp4',
        '.webm': 'video/webm',
        '.ogv': 'video/ogg',
        '.mov': 'video/quicktime',
        '.avi': 'video/x-msvideo',
        '.mkv': 'video/x-matroska',
        '.m4v': 'video/x-m4v',
        '.mp3': 'audio/mpeg',
        '.wav': 'audio/wav',
        '.flac': 'audio/flac',
        '.aac': 'audio/aac',
        '.m4a': 'audio/mp4',
        '.ogg': 'audio/ogg',
        '.oga': 'audio/ogg',
      }

      const mimeType = mediaMimeTypes[ext] || 'application/octet-stream'

      // Handle Range requests for seeking
      const range = req.headers.range

      if (range) {
        const parts = range.replace(/bytes=/, '').split('-')
        const start = parseInt(parts[0], 10)
        const end = parts[1] ? parseInt(parts[1], 10) : fileSize - 1
        const chunkSize = end - start + 1

        res.statusCode = 206
        res.setHeader('Content-Range', `bytes ${start}-${end}/${fileSize}`)
        res.setHeader('Accept-Ranges', 'bytes')
        res.setHeader('Content-Length', chunkSize)
        res.setHeader('Content-Type', mimeType)

        const stream = createReadStream(filePath, { start, end })
        stream.pipe(res)
      } else {
        res.setHeader('Content-Length', fileSize)
        res.setHeader('Content-Type', mimeType)
        res.setHeader('Accept-Ranges', 'bytes')

        createReadStream(filePath).pipe(res)
      }
      return
    }

    // Handle HLS playlist generation for videos
    if (url.pathname.startsWith('/hls/') && url.pathname.endsWith('.m3u8')) {
      const token = url.pathname.slice(5, -5) // Remove '/hls/' and '.m3u8'
      const tokenData = streamTokens.get(token)

      if (!tokenData || Date.now() > tokenData.expires) {
        if (tokenData) streamTokens.delete(token)
        res.statusCode = 401
        res.end('Token expired or invalid')
        return
      }

      const fileStat = await stat(tokenData.path)
      const duration = 0 // We don't know actual duration without ffprobe
      const segmentDuration = 10

      // Generate a simple HLS playlist that references the stream endpoint
      // This allows seeking via HLS protocol
      const playlist = `#EXTM3U
#EXT-X-VERSION:3
#EXT-X-TARGETDURATION:${segmentDuration}
#EXT-X-PLAYLIST-TYPE:VOD
#EXTINF:${segmentDuration},
/stream/${token}
#EXT-X-ENDLIST`

      res.setHeader('Content-Type', 'application/vnd.apple.mpegurl')
      res.end(playlist)
      return
    }

    const staticDir = path.join(__dirname, '../client')
    let filePath = path.join(staticDir, url.pathname)

    if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
      filePath = path.join(staticDir, 'index.html')
    }

    if (!fs.existsSync(filePath)) {
      res.statusCode = 404
      res.end('Not found')
      return
    }

    const ext = path.extname(filePath)
    const mimeTypes: Record<string, string> = {
      '.html': 'text/html',
      '.js': 'application/javascript',
      '.css': 'text/css',
      '.json': 'application/json',
      '.png': 'image/png',
      '.jpg': 'image/jpeg',
      '.svg': 'image/svg+xml',
      '.woff': 'font/woff',
      '.woff2': 'font/woff2',
    }

    res.setHeader('Content-Type', mimeTypes[ext] || 'application/octet-stream')

    const acceptEncoding = req.headers['accept-encoding'] || ''
    if (acceptEncoding.includes('gzip') && ['.html', '.js', '.css', '.json'].includes(ext)) {
      const content = await readFile(filePath)
      const compressed = await gzipAsync(content)
      res.setHeader('Content-Encoding', 'gzip')
      res.end(compressed)
    } else {
      createReadStream(filePath).pipe(res)
    }
  } catch (error) {
    console.error('Error:', error)
    res.statusCode = 500
    res.setHeader('Content-Type', 'application/json')
    res.end(JSON.stringify({ success: false, error: (error as Error).message }))
  }
}

setInterval(() => {
  const now = Date.now()
  const timeout = 30 * 60 * 1000
  for (const [key, session] of sessions) {
    if (now - session.lastAccess > timeout) {
      sessions.delete(key)
    }
  }
  // Clean up expired stream tokens
  for (const [token, data] of streamTokens) {
    if (now > data.expires) {
      streamTokens.delete(token)
    }
  }
}, 60 * 1000)

export function startServer(port: number): void {
  const server = http.createServer(handleRequest)

  server.listen(port, () => {
    console.log(`Files server running on http://localhost:${port}`)
    console.log('Press Ctrl+C to stop')
  })
}

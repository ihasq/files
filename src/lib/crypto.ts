import nacl from 'tweetnacl'
import { encodeBase64, decodeBase64 } from 'tweetnacl-util'

export interface KeyPair {
  publicKey: Uint8Array
  secretKey: Uint8Array
}

export interface EncryptedData {
  nonce: string
  ciphertext: string
}

export function generateKeyPair(): KeyPair {
  return nacl.box.keyPair()
}

export function computeSharedKey(mySecretKey: Uint8Array, theirPublicKey: Uint8Array): Uint8Array {
  return nacl.box.before(theirPublicKey, mySecretKey)
}

export function encrypt(data: Uint8Array, sharedKey: Uint8Array): EncryptedData {
  const nonce = nacl.randomBytes(nacl.secretbox.nonceLength)
  const ciphertext = nacl.secretbox(data, nonce, sharedKey)
  return {
    nonce: encodeBase64(nonce),
    ciphertext: encodeBase64(ciphertext)
  }
}

export function decrypt(encryptedData: EncryptedData, sharedKey: Uint8Array): Uint8Array | null {
  const nonce = decodeBase64(encryptedData.nonce)
  const ciphertext = decodeBase64(encryptedData.ciphertext)
  return nacl.secretbox.open(ciphertext, nonce, sharedKey)
}

export function encryptString(text: string, sharedKey: Uint8Array): EncryptedData {
  const data = new TextEncoder().encode(text)
  return encrypt(data, sharedKey)
}

export function decryptString(encryptedData: EncryptedData, sharedKey: Uint8Array): string | null {
  const decrypted = decrypt(encryptedData, sharedKey)
  if (!decrypted) return null
  return new TextDecoder().decode(decrypted)
}

export function publicKeyToBase64(publicKey: Uint8Array): string {
  return encodeBase64(publicKey)
}

export function base64ToPublicKey(base64: string): Uint8Array {
  return decodeBase64(base64)
}

export class CryptoSession {
  private keyPair: KeyPair
  private sharedKey: Uint8Array | null = null

  constructor() {
    this.keyPair = generateKeyPair()
  }

  getPublicKey(): string {
    return publicKeyToBase64(this.keyPair.publicKey)
  }

  setServerPublicKey(serverPublicKeyBase64: string): void {
    const serverPublicKey = base64ToPublicKey(serverPublicKeyBase64)
    this.sharedKey = computeSharedKey(this.keyPair.secretKey, serverPublicKey)
  }

  encrypt(data: Uint8Array): EncryptedData {
    if (!this.sharedKey) throw new Error('Shared key not established')
    return encrypt(data, this.sharedKey)
  }

  decrypt(encryptedData: EncryptedData): Uint8Array | null {
    if (!this.sharedKey) throw new Error('Shared key not established')
    return decrypt(encryptedData, this.sharedKey)
  }

  encryptString(text: string): EncryptedData {
    if (!this.sharedKey) throw new Error('Shared key not established')
    return encryptString(text, this.sharedKey)
  }

  decryptString(encryptedData: EncryptedData): string | null {
    if (!this.sharedKey) throw new Error('Shared key not established')
    return decryptString(encryptedData, this.sharedKey)
  }

  isEstablished(): boolean {
    return this.sharedKey !== null
  }
}

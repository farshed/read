import type { Archive } from './archive'
import { elements, parseXml } from './markup'

const IDPF = 'http://www.idpf.org/2008/embedding'
const ADOBE = 'http://ns.adobe.com/pdf/enc#RC'

export class ProtectedBookError extends Error {
  constructor() {
    super('This book is copy protected (DRM), so it cannot be opened here.')
  }
}

export async function readObfuscatedFonts(archive: Archive): Promise<Map<string, string>> {
  const fonts = new Map<string, string>()
  const source = await archive.text('META-INF/encryption.xml')
  if (!source) return fonts
  for (const data of elements(parseXml(source), 'EncryptedData')) {
    const algorithm = elements(data, 'EncryptionMethod')[0]?.getAttribute('Algorithm') ?? ''
    const uri = elements(data, 'CipherReference')[0]?.getAttribute('URI')
    if (algorithm !== IDPF && algorithm !== ADOBE) throw new ProtectedBookError()
    if (uri) fonts.set(decodeURIComponent(uri), algorithm)
  }
  return fonts
}

async function fontKey(algorithm: string, identifier: string): Promise<{ key: Uint8Array; length: number }> {
  if (algorithm === IDPF) {
    const id = new TextEncoder().encode(identifier.replace(/\s/g, ''))
    return { key: new Uint8Array(await crypto.subtle.digest('SHA-1', id)), length: 1040 }
  }
  const hex = identifier.replace(/^urn:uuid:/i, '').replace(/[^0-9a-f]/gi, '')
  const key = Uint8Array.from(hex.match(/../g) ?? [], (pair) => parseInt(pair, 16))
  return { key, length: 1024 }
}

export async function revealFont(bytes: Uint8Array<ArrayBuffer>, algorithm: string, identifier: string) {
  const { key, length } = await fontKey(algorithm, identifier)
  if (!key.length) return bytes
  const result = bytes.slice()
  for (let i = 0; i < Math.min(length, result.length); i++) result[i] ^= key[i % key.length]
  return result
}

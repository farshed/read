const ORIGIN = 'http://epub.invalid'

export interface ResolvedPath {
  path: string
  fragment: string
}

function safeDecode(value: string) {
  try {
    return decodeURIComponent(value)
  } catch {
    return value
  }
}

export function resolvePath(basePath: string, href: string): ResolvedPath | null {
  const base = `${ORIGIN}/${basePath.split('/').map(encodeURIComponent).join('/')}`
  try {
    const url = new URL(href.trim(), base)
    if (url.origin !== ORIGIN) return null
    return { path: safeDecode(url.pathname.slice(1)), fragment: safeDecode(url.hash.slice(1)) }
  } catch {
    return null
  }
}

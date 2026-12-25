const XML_ENTITIES = new Set(['amp', 'lt', 'gt', 'quot', 'apos'])
const entityCache = new Map<string, string>()

function decodeEntity(entity: string) {
  let decoded = entityCache.get(entity)
  if (decoded === undefined) {
    decoded = new DOMParser().parseFromString(entity, 'text/html').body.textContent ?? entity
    entityCache.set(entity, decoded)
  }
  return decoded
}

function replaceNamedEntities(source: string) {
  return source.replace(/&([a-z][a-z0-9]*);/gi, (entity, name: string) => {
    if (XML_ENTITIES.has(name)) return entity
    const decoded = decodeEntity(entity)
    return decoded === entity ? `&amp;${name};` : decoded
  })
}

export function parseXml(source: string): Document {
  const clean = replaceNamedEntities(source.replace(/^\uFEFF/, '').trimStart())
  return new DOMParser().parseFromString(clean, 'application/xml')
}

function hasParseError(doc: Document) {
  return doc.getElementsByTagName('parsererror').length > 0
}

export function parseMarkup(source: string): Document {
  const doc = parseXml(source)
  if (!hasParseError(doc) && doc.documentElement?.localName === 'html') return doc
  return new DOMParser().parseFromString(source, 'text/html')
}

export function elements(root: Document | Element, name: string): Element[] {
  return Array.from(root.getElementsByTagNameNS('*', name))
}

export function childrenNamed(root: Element, name: string): Element[] {
  return Array.from(root.children).filter((child) => child.localName === name)
}

export function textOf(node: Element | undefined | null): string {
  return (node?.textContent ?? '').replace(/\s+/g, ' ').trim()
}

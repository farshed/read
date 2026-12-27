import type { SectionFrame } from '../engine/frame'

const XHTML = 'http://www.w3.org/1999/xhtml'
const SAFE_NAME = /^[a-zA-Z_][\w.-]*$/
const BLOB_URL = /blob:[^"'()<>\s&]+/g

export class Unsupported3dError extends Error {
  constructor() {
    super('3D view does not work in this browser.')
  }
}

export function serializeForSvg(root: Element): string {
  const walker = root.ownerDocument.createTreeWalker(root, 128)
  const comments: Node[] = []
  while (walker.nextNode()) comments.push(walker.currentNode)
  for (const comment of comments) comment.parentNode?.removeChild(comment)

  for (const element of [root, ...root.querySelectorAll('*')]) {
    for (const attribute of Array.from(element.attributes)) {
      if (!attribute.namespaceURI && !SAFE_NAME.test(attribute.name)) element.removeAttributeNode(attribute)
      else if (!attribute.namespaceURI && attribute.name === 'xmlns') element.removeAttributeNode(attribute)
    }
    if (element !== root && element.namespaceURI === XHTML && !SAFE_NAME.test(element.localName)) {
      element.replaceWith(...element.childNodes)
    }
  }
  for (const element of root.querySelectorAll('meta, title, audio, video')) element.remove()
  return new XMLSerializer().serializeToString(root).replace(/[^\P{Cc}\t\n\r]|\uFFFE|\uFFFF/gu, '')
}

export class SectionPainter {
  private readonly inlined = new Map<string, Promise<string>>()

  async inlineResources(markup: string) {
    const urls = Array.from(new Set(markup.match(BLOB_URL) ?? []))
    const data = new Map(await Promise.all(urls.map(async (url) => [url, await this.inline(url)] as const)))
    return markup.replace(BLOB_URL, (url) => data.get(url) ?? 'data:,')
  }

  private inline(url: string): Promise<string> {
    let data = this.inlined.get(url)
    if (!data) {
      data = fetch(url)
        .then((response) => response.blob())
        .then(
          (blob) =>
            new Promise<string>((resolve, reject) => {
              const reader = new FileReader()
              reader.onload = () => resolve(reader.result as string)
              reader.onerror = () => reject(reader.error)
              reader.readAsDataURL(blob)
            }),
        )
        .catch(() => 'data:,')
      this.inlined.set(url, data)
    }
    return data
  }

  async draw(frame: SectionFrame, area: { left: number; width: number; height: number }, scale: number): Promise<HTMLImageElement> {
    const root = frame.document.documentElement.cloneNode(true) as HTMLElement
    for (const child of Array.from(root.children)) {
      if (child.localName !== 'head' && child.localName !== 'body') child.remove()
    }
    const overrides: Record<string, string> = {
      position: 'static',
      overflow: 'visible',
      width: `${frame.element.offsetWidth}px`,
      height: `${area.height}px`,
      'margin-left': `${-area.left}px`,
      background: 'none',
    }
    for (const [name, value] of Object.entries(overrides)) root.style.setProperty(name, value, 'important')

    const fontSize = frame.document.defaultView!.getComputedStyle(frame.document.documentElement).fontSize
    const markup = await this.inlineResources(serializeForSvg(root))
    const { width, height } = area
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width * scale}" height="${height * scale}" viewBox="0 0 ${width} ${height}" style="font-size:${fontSize}"><foreignObject x="0" y="0" width="${width}" height="${height}">${markup}</foreignObject></svg>`
    const image = new Image()
    image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg.toWellFormed())}`
    await image.decode()
    return image
  }
}

export function assertReadable(context: CanvasRenderingContext2D) {
  try {
    context.getImageData(0, 0, 1, 1)
  } catch {
    throw new Unsupported3dError()
  }
}

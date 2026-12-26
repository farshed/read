import { GlobalWorkerOptions, getDocument, type PDFDocumentLoadingTask, type PDFDocumentProxy } from 'pdfjs-dist'
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url'
import { BookSource, type BookInfo, type LinkTarget, type TocItem } from '../books/source'
import { readSectionText, type SectionText } from '../epub/text'
import { pdfPageHtml, textLayerHtml, type MeasureText, type PdfLink, type PdfTextItem } from './layer'

GlobalWorkerOptions.workerSrc = workerUrl

const PAGE_SCALE = 1.5
const LONGEST_SIDE = 2400
const COVER_WIDTH = 600
const KEPT_PAGES = 16
const PAGE_PREFIX = 'page-'
const POOR_TITLE = /^(untitled.*|microsoft word.*|.*\.(docx?|indd|tex|dvi|pdf|qxd))$/i

interface PageParts {
  width: number
  height: number
  layer: string
}

type OutlineItem = Awaited<ReturnType<PDFDocumentProxy['getOutline']>>[number]

const measureText: MeasureText = (() => {
  let context: CanvasRenderingContext2D | null = null
  return (text, fontFamily, fontSize) => {
    context ??= document.createElement('canvas').getContext('2d')!
    context.font = `${fontSize}px ${fontFamily}`
    return context.measureText(text).width
  }
})()

function assetUrl(name: string) {
  return new URL(`${import.meta.env.BASE_URL}pdf/${name}/`, document.baseURI).href
}

export class PdfBook extends BookSource {
  private readonly pages = new Map<number, Promise<{ html: string; url: string }>>()
  private readonly parts = new Map<number, Promise<PageParts>>()

  private constructor(
    readonly info: BookInfo,
    private readonly pdf: PDFDocumentProxy,
    private readonly task: PDFDocumentLoadingTask,
  ) {
    super()
  }

  static async open(file: Blob, fileName: string): Promise<PdfBook> {
    const task = getDocument({
      data: await file.arrayBuffer(),
      cMapUrl: assetUrl('cmaps'),
      standardFontDataUrl: assetUrl('standard_fonts'),
      wasmUrl: assetUrl('wasm'),
      iccUrl: assetUrl('iccs'),
    })
    const pdf = await task.promise.catch((error: Error) => {
      void task.destroy()
      throw new Error(
        error.name === 'PasswordException' ? 'This PDF needs a password, so it cannot be opened here.' : 'This file is not a valid PDF.',
      )
    })
    const [metadata, outline] = await Promise.all([
      pdf.getMetadata().catch(() => null),
      pdf.getOutline().catch(() => null),
    ])
    const details = (metadata?.info ?? {}) as Record<string, unknown>
    const text = (name: string) => (typeof details[name] === 'string' ? (details[name] as string).trim() : '')
    const title = text('Title')
    const info: BookInfo = {
      title: title && !POOR_TITLE.test(title) ? title : fileName.replace(/\.pdf$/i, '').replace(/_/g, ' ') || 'Untitled',
      author: text('Author') || 'Unknown Author',
      description: text('Subject') || undefined,
      language: text('Language') || undefined,
      subjects: [],
      fixedLayout: true,
      rtl: false,
      spine: Array.from({ length: pdf.numPages }, () => ({})),
      toc: await readOutline(pdf, outline ?? []),
    }
    return new PdfBook(info, pdf, task)
  }

  close() {
    for (const page of this.pages.values()) page.then(({ url }) => URL.revokeObjectURL(url)).catch(() => undefined)
    this.pages.clear()
    this.parts.clear()
    super.close()
    void this.task.destroy()
  }

  async coverBlob() {
    return this.renderPage(0, (width) => COVER_WIDTH / width)
  }

  async sectionLength() {
    return 1
  }

  async sectionHtml(section: number) {
    let page = this.pages.get(section)
    this.pages.delete(section)
    page ??= this.buildPage(section)
    this.pages.set(section, page)
    page.catch(() => this.pages.delete(section))
    for (const [key, old] of this.pages) {
      if (this.pages.size <= KEPT_PAGES) break
      this.pages.delete(key)
      old.then(({ url }) => URL.revokeObjectURL(url)).catch(() => undefined)
    }
    return (await page).html
  }

  protected async readText(section: number): Promise<SectionText> {
    const parts = await this.readParts(section)
    const html = pdfPageHtml({ ...parts, image: '', links: [] })
    return readSectionText(new DOMParser().parseFromString(html, 'text/html'))
  }

  resolveLink(_section: number, href: string): LinkTarget | null {
    const page = /^#page-(\d+)$/.exec(href)?.[1]
    return page === undefined ? null : { section: Number(page), fragment: '' }
  }

  tocTarget(item: TocItem): LinkTarget | null {
    return item.path === null ? null : { section: Number(item.path.slice(PAGE_PREFIX.length)), fragment: '' }
  }

  async noteText() {
    return null
  }

  private readParts(section: number): Promise<PageParts> {
    let parts = this.parts.get(section)
    if (!parts) {
      parts = this.extractParts(section)
      this.parts.set(section, parts)
      parts.catch(() => this.parts.delete(section))
    }
    return parts
  }

  private async extractParts(section: number): Promise<PageParts> {
    const page = await this.pdf.getPage(section + 1)
    const viewport = page.getViewport({ scale: PAGE_SCALE })
    const content = await page.getTextContent()
    const items = content.items.filter((item) => 'str' in item) as PdfTextItem[]
    return {
      width: Math.round(viewport.width),
      height: Math.round(viewport.height),
      layer: textLayerHtml(items, content.styles, viewport, measureText),
    }
  }

  private async buildPage(section: number) {
    const [parts, links, image] = await Promise.all([
      this.readParts(section),
      this.readLinks(section).catch(() => []),
      this.renderPage(section, (width, height) => LONGEST_SIDE / Math.max(width, height)),
    ])
    const url = URL.createObjectURL(image)
    return { html: pdfPageHtml({ ...parts, image: url, links }), url }
  }

  private async renderPage(section: number, scaleOf: (width: number, height: number) => number): Promise<Blob> {
    const page = await this.pdf.getPage(section + 1)
    const natural = page.getViewport({ scale: 1 })
    const viewport = page.getViewport({ scale: scaleOf(natural.width, natural.height) })
    const canvas = document.createElement('canvas')
    canvas.width = Math.round(viewport.width)
    canvas.height = Math.round(viewport.height)
    await page.render({ canvas, viewport, background: '#ffffff' }).promise
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.94))
    canvas.width = 0
    if (!blob) throw new Error('This page could not be drawn.')
    return blob
  }

  private async readLinks(section: number): Promise<PdfLink[]> {
    const page = await this.pdf.getPage(section + 1)
    const viewport = page.getViewport({ scale: PAGE_SCALE })
    const links: PdfLink[] = []
    for (const annotation of await page.getAnnotations()) {
      if (annotation.subtype !== 'Link') continue
      const target = annotation.url ? null : await pageOfDestination(this.pdf, annotation.dest)
      const href: string | null = annotation.url ?? (target === null ? null : `#${PAGE_PREFIX}${target}`)
      if (!href) continue
      const [x1, y1, x2, y2] = annotation.rect as number[]
      const [ax, ay] = viewport.convertToViewportPoint(x1, y1)
      const [bx, by] = viewport.convertToViewportPoint(x2, y2)
      links.push({
        href,
        rect: { left: Math.min(ax, bx), top: Math.min(ay, by), width: Math.abs(ax - bx), height: Math.abs(ay - by) },
      })
    }
    return links
  }
}

async function pageOfDestination(pdf: PDFDocumentProxy, destination: unknown): Promise<number | null> {
  try {
    const explicit = typeof destination === 'string' ? await pdf.getDestination(destination) : destination
    const page = Array.isArray(explicit) ? explicit[0] : null
    if (typeof page === 'number') return page
    return page ? await pdf.getPageIndex(page) : null
  } catch {
    return null
  }
}

async function readOutline(pdf: PDFDocumentProxy, items: OutlineItem[], prefix = 'toc'): Promise<TocItem[]> {
  return Promise.all(
    items.map(async (item, index) => {
      const id = `${prefix}-${index}`
      const [page, children] = await Promise.all([
        pageOfDestination(pdf, item.dest),
        readOutline(pdf, item.items as OutlineItem[], id),
      ])
      return {
        id,
        label: item.title.trim() || 'Untitled',
        path: page === null ? (children[0]?.path ?? null) : `${PAGE_PREFIX}${page}`,
        fragment: '',
        children,
      }
    }),
  )
}

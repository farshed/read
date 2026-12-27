import { LeafStore, sameLeaf, type Leaf } from '../book3d/leaves'
import { SectionFrame } from '../engine/frame'
import type { ReaderStyle, Target } from '../engine/types'
import type { EpubBook } from '../epub/book'
import { preparePageBreaks } from './breaks'
import { BACK_COVER, FRONT_COVER, coverPage, type CoverImage } from './cover'
import { Pictures, sectionLayout } from './layout'
import { prepareLinks, type PdfTarget } from './links'
import { createPdf, FOOTER_HEIGHT, type PageLayout } from './write'

export function coverImageUrl(body: HTMLElement) {
  const images = body.querySelectorAll('img, image')
  if (images.length !== 1 || body.querySelector('svg :is(path, use, rect, text, polygon, circle)')) return null
  const content = body.cloneNode(true) as HTMLElement
  for (const node of content.querySelectorAll('style, title, desc, [hidden]')) node.remove()
  if (content.textContent?.trim()) return null
  const image = images[0]
  return image.getAttribute('src') ?? image.getAttribute('href') ?? image.getAttribute('xlink:href')
}

async function renderCover(
  pictures: Pictures, url: string, frame: SectionFrame, size: { width: number; height: number }, targets: WeakMap<Element, PdfTarget>,
) {
  const image = frame.body.querySelector('img') ?? new Image()
  if (!image.src) image.src = url
  if (!image.naturalWidth) await image.decode().catch(() => undefined)
  if (!image.naturalWidth || !image.naturalHeight) return null

  const blob = await pictures.load(url)
  if (!blob) return null
  const page = coverPage({ blob, width: image.naturalWidth, height: image.naturalHeight }, size, frame.section)
  const anchor = frame.body.querySelector('img, image')?.closest('a')
  const target = anchor && targets.get(anchor)
  if (target) page.links = [{ left: 0, top: 0, width: page.width, height: page.height, target }]
  return page
}

export type PdfStyle = ReaderStyle & { links?: boolean; cover?: CoverImage; backCover?: CoverImage }

interface ExportOptions {
  source: EpubBook
  title: string
  author: string
  style: PdfStyle
  host: HTMLElement
  signal: AbortSignal
  focus?: Target
  onFocus?: (layout: PageLayout, leaf: Leaf) => void
  onPage: (layout: PageLayout, progress: number, leaf: Leaf, target: Target) => void
}

export async function exportPdf({ source, title, author, style, host, signal, focus, onFocus, onPage }: ExportOptions) {
  signal.throwIfAborted()
  const pdf = await createPdf(title, author)
  const targets = new WeakMap<Element, PdfTarget>()
  const color = style.links === false ? null : source.info.fixedLayout ? '#0066cc' : style.colors.link
  const store = await LeafStore.create(source, style, async (section) => {
    signal.throwIfAborted()
    const frame = await SectionFrame.load(host, section, source, { signal })
    prepareLinks(frame.body, source, section, color, targets)
    return frame
  }, { beforePagination: preparePageBreaks, footerHeight: FOOTER_HEIGHT })
  const pictures = new Pictures()
  const { coverSection } = source.info
  const sections = source.info.spine.map((_, index) => index)
  if (coverSection !== null && coverSection > 0) {
    sections.splice(coverSection, 1)
    sections.unshift(coverSection)
  }
  const background = source.info.fixedLayout ? '#ffffff' : style.colors.background
  const margin = source.info.fixedLayout ? FOOTER_HEIGHT : store.margins.bottom
  const ink = source.info.fixedLayout ? '#000000' : style.colors.text
  const backCover = style.backCover && coverPage(style.backCover, store.size, BACK_COVER.section)
  const total = sections.length + (backCover ? 1 : 0)
  let pageNumber = 0
  async function addPage(layout: PageLayout, progress: number, leaf: Leaf, target: Target) {
    pageNumber++
    const output = layout.isCover ? layout : { ...layout, footer: { number: pageNumber, margin, ink } }
    await pdf.addPage(output)
    onPage(output, progress, leaf, target)
  }
  let lastYield = performance.now()
  try {
    let preview: { leaf: Leaf; layout: PageLayout } | undefined
    if (backCover && focus?.section === BACK_COVER.section) {
      onFocus?.(backCover, BACK_COVER)
    } else if (focus && onFocus && focus.section >= 0 && !(focus.section === sections[0] && 'page' in focus && focus.page === 0)) {
      const leaf = await store.find(focus)
      const getPage = await sectionLayout(store, leaf.section, pictures, background, targets)
      signal.throwIfAborted()
      preview = { leaf, layout: getPage(leaf) }
      onFocus(preview.layout, leaf)
      if (leaf.section !== sections[0]) store.keepNear([])
    }
    for (const [position, section] of sections.entries()) {
      signal.throwIfAborted()
      const { frame, pages } = await store.open(section)
      const url = position === 0 && coverImageUrl(frame.body)
      const cover = url && (style.cover
        ? coverPage(style.cover, store.size, section)
        : await renderCover(pictures, url, frame, store.size, targets))
      if (cover) {
        signal.throwIfAborted()
        const leaf = { section, page: 0 }
        await addPage(cover, 1 / total, leaf, leaf)
        store.keepNear([])
        continue
      }
      const selector = '[epub\\:type~="cover"], [role~="doc-cover"]'
      const markedCover = position === 0 && (section === coverSection || frame.body.matches(selector) || !!frame.body.querySelector(selector))
      if (position === 0 && style.cover && !markedCover) {
        await addPage(coverPage(style.cover, store.size, FRONT_COVER.section), 0, FRONT_COVER, FRONT_COVER)
      }
      const getPage = await sectionLayout(store, section, pictures, background, targets)
      for (let page = 0; page < pages; page++) {
        signal.throwIfAborted()
        const leaf = { section, page }
        const isCover = markedCover && page === 0
        let layout = preview && sameLeaf(leaf, preview.leaf) ? preview.layout : getPage(leaf)
        if (isCover) layout = style.cover ? coverPage(style.cover, store.size, section) : { ...layout, isCover: true }
        const { start, end } = store.range(leaf)
        const target = start < end ? { section, offset: start } : leaf
        await addPage(layout, (position + (page + 1) / pages) / total, leaf, target)
        if (performance.now() - lastYield > 32) {
          await new Promise((resolve) => setTimeout(resolve, 0))
          lastYield = performance.now()
        }
      }
      store.keepNear([])
    }
    signal.throwIfAborted()
    if (backCover) await addPage(backCover, 1, BACK_COVER, BACK_COVER)
    signal.throwIfAborted()
    return await pdf.save()
  } finally {
    store.close()
  }
}

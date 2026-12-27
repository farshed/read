import type { BookSource } from '../books/source'
import { readerCss, verticalMargin, type Geometry } from '../engine/css'
import type { SectionFrame } from '../engine/frame'
import { naturalSize } from '../engine/fixed'
import type { ReaderStyle, Target } from '../engine/types'
import type { TextSpan } from '../epub/text'
import { SectionPainter, assertReadable } from './raster'

const PAGE_WIDTH = 600
const PAGE_HEIGHT = 860
const FIXED_HEIGHT = 1000
const PIXELS = 2
const PAGES_PER_IMAGE = 4

export interface Leaf {
  section: number
  page: number
}

interface OpenSection {
  frame: SectionFrame
  pages: number
  rtl: boolean
  left: number
  top: number
  scale: number
  width: number
  height: number
}

export interface PagePoint {
  x: number
  y: number
}

export const leafKey = ({ section, page }: Leaf) => `${section}:${page}`

export const sameLeaf = (a: Leaf | null, b: Leaf | null) => a?.section === b?.section && a?.page === b?.page

interface PaginationOptions {
  beforePagination?: (doc: Document) => void
  footerHeight?: number
}

export function leafMargins(style: Pick<ReaderStyle, 'margin' | 'verticalMargin'>, footerHeight = 0) {
  const vertical = verticalMargin(PAGE_HEIGHT, style.verticalMargin)
  return {
    horizontal: Math.round(PAGE_WIDTH * style.margin / 100),
    top: vertical ?? 56,
    bottom: Math.max(vertical ?? 64, footerHeight),
  }
}

export class LeafStore {
  readonly size: { width: number; height: number }
  readonly margins: ReturnType<typeof leafMargins>
  readonly counts: (number | undefined)[] = []
  private readonly fixed: boolean
  private readonly opened = new Map<number, OpenSection>()
  private readonly pending = new Map<number, Promise<OpenSection>>()
  private readonly images = new Map<string, Promise<HTMLImageElement>>()
  private readonly ranges = new Map<string, TextSpan>()
  private readonly painter = new SectionPainter()
  private readonly geometry: Geometry
  private closed = false

  private constructor(
    private readonly source: BookSource,
    private readonly style: ReaderStyle,
    private readonly createFrame: (section: number) => Promise<SectionFrame>,
    aspect: number | null,
    private readonly options: PaginationOptions,
  ) {
    this.fixed = aspect !== null
    this.size = aspect === null ? { width: PAGE_WIDTH, height: PAGE_HEIGHT } : { width: Math.round(FIXED_HEIGHT * aspect), height: FIXED_HEIGHT }
    this.margins = leafMargins(style, options.footerHeight)
    const { horizontal: margin, top, bottom } = this.margins
    this.geometry = {
      mode: 'paged',
      width: PAGE_WIDTH,
      height: PAGE_HEIGHT - top - bottom,
      columns: 1,
      margin,
      columnWidth: PAGE_WIDTH - 2 * margin,
    }
  }

  static async create(
    source: BookSource, style: ReaderStyle, createFrame: (section: number) => Promise<SectionFrame>,
    options: PaginationOptions = {},
  ) {
    if (!source.info.fixedLayout) return new LeafStore(source, style, createFrame, null, options)
    const first = await createFrame(0)
    const { width, height } = naturalSize(first)
    first.destroy()
    return new LeafStore(source, style, createFrame, Math.max(0.4, Math.min(1.9, width / height)), options)
  }

  open(section: number): Promise<OpenSection> {
    let promise = this.pending.get(section)
    if (!promise) {
      promise = this.createFrame(section).then(async (frame) => {
        const opened = this.fixed ? await this.openFixed(frame) : await this.openFlowing(frame)
        if (this.closed || this.pending.get(section) !== promise) frame.destroy()
        else this.opened.set(section, opened)
        return opened
      })
      this.pending.set(section, promise)
      promise.catch(() => this.pending.delete(section))
    }
    return promise
  }

  private async openFlowing(frame: SectionFrame): Promise<OpenSection> {
    const { width, height, margin } = this.geometry
    frame.setSize(width, height)
    this.options.beforePagination?.(frame.document)
    await frame.applyCss(readerCss(this.style, this.geometry))
    const pages = Math.max(1, Math.round((frame.body.scrollWidth + 2 * margin) / width))
    const rtl = frame.document.defaultView!.getComputedStyle(frame.body).direction === 'rtl'
    this.counts[frame.section] = pages
    return { frame, pages, rtl, left: 0, top: this.margins.top, scale: 1, width, height }
  }

  private async openFixed(frame: SectionFrame): Promise<OpenSection> {
    const { width, height } = naturalSize(frame)
    const availableHeight = this.size.height - (this.options.footerHeight ?? 0)
    const scale = Math.min(this.size.width / width, availableHeight / height)
    frame.setSize(width, height)
    await frame.applyCss(readerCss(this.style, { mode: 'fixed', width, height, columns: 1, margin: 0, columnWidth: width }))
    this.counts[frame.section] = 1
    return {
      frame,
      pages: 1,
      rtl: false,
      left: (this.size.width - width * scale) / 2,
      top: (availableHeight - height * scale) / 2,
      scale,
      width,
      height,
    }
  }

  async count(section: number) {
    if (this.counts[section] || this.pending.has(section)) return false
    if (this.fixed) {
      this.counts[section] = 1
      return true
    }
    const frame = await this.createFrame(section)
    if (!this.closed) await this.openFlowing(frame)
    frame.destroy()
    return true
  }

  keepNear(sections: number[]) {
    for (const [section, promise] of this.pending) {
      if (sections.some((kept) => Math.abs(kept - section) <= 1)) continue
      this.pending.delete(section)
      this.opened.delete(section)
      for (const kept of [this.images, this.ranges]) {
        for (const key of kept.keys()) if (key.startsWith(`${section}:`)) kept.delete(key)
      }
      promise.then(({ frame }) => frame.destroy()).catch(() => undefined)
    }
  }

  close() {
    this.closed = true
    for (const promise of this.pending.values()) promise.then(({ frame }) => frame.destroy()).catch(() => undefined)
    this.pending.clear()
    this.opened.clear()
    this.images.clear()
  }

  async after({ section, page }: Leaf): Promise<Leaf | null> {
    const { pages } = await this.open(section)
    if (page + 1 < pages) return { section, page: page + 1 }
    return section + 1 < this.source.sectionCount ? { section: section + 1, page: 0 } : null
  }

  async before({ section, page }: Leaf): Promise<Leaf | null> {
    if (page > 0) return { section, page: page - 1 }
    if (section === 0) return null
    const { pages } = await this.open(section - 1)
    return { section: section - 1, page: pages - 1 }
  }

  async spreadAt(leaf: Leaf): Promise<[Leaf | null, Leaf | null]> {
    if (leaf.section === 0 && leaf.page === 0) return [null, leaf]
    if (!this.fixed) return [leaf, await this.after(leaf)]
    const first = { section: leaf.section % 2 ? leaf.section : leaf.section - 1, page: 0 }
    return [first, await this.after(first)]
  }

  async find(target: Target): Promise<Leaf> {
    const { section } = target
    const opened = await this.open(section)
    const last = opened.pages - 1
    if (this.fixed) return { section, page: 0 }
    if ('atEnd' in target) return { section, page: last }
    if ('page' in target) return { section, page: Math.min(last, target.page) }
    if ('fraction' in target) return { section, page: Math.min(last, Math.floor(target.fraction * opened.pages)) }
    if ('offset' in target && target.offset <= 0) return { section, page: 0 }
    const rect = 'offset' in target ? opened.frame.rectAt(target.offset) : opened.frame.rectOfFragment(target.fragment)
    if (rect) return { section, page: Math.min(last, this.pageOfRect(opened, rect)) }
    return { section, page: 'offset' in target ? last : 0 }
  }

  pageOfOffset(section: number, offset: number): number | null {
    const opened = this.opened.get(section)
    if (!opened) return null
    const rect = offset > 0 && !this.fixed ? opened.frame.rectAt(offset) : null
    return rect ? this.pageOfRect(opened, rect) : 0
  }

  private pageOfRect({ rtl, width }: OpenSection, rect: DOMRect): number {
    const distance = rtl ? width - rect.right : rect.left
    return Math.max(0, Math.floor((distance + 1) / width))
  }

  range(leaf: Leaf): TextSpan {
    const key = leafKey(leaf)
    let span = this.ranges.get(key)
    if (!span && this.opened.has(leaf.section)) {
      span = this.measureRange(leaf)
      this.ranges.set(key, span)
    }
    return span ?? { start: 0, end: 0 }
  }

  private measureRange({ section, page }: Leaf): TextSpan {
    const opened = this.opened.get(section)!
    const { frame, pages } = opened
    const startOf = (index: number) => frame.firstOffset((rect) => this.pageOfRect(opened, rect) >= index)
    return {
      start: page === 0 ? 0 : startOf(page),
      end: page + 1 < pages ? startOf(page + 1) : frame.index.length,
    }
  }

  private originOf({ rtl, width }: OpenSection, page: number) {
    return (rtl ? -page : page) * width
  }

  private toFrame(opened: OpenSection, page: number, { x, y }: PagePoint): PagePoint {
    return { x: (x - opened.left) / opened.scale + this.originOf(opened, page), y: (y - opened.top) / opened.scale }
  }

  private toPage(opened: OpenSection, page: number, rect: DOMRect): DOMRect {
    const { left, top, scale } = opened
    return new DOMRect(
      (rect.left - this.originOf(opened, page)) * scale + left,
      rect.top * scale + top,
      rect.width * scale,
      rect.height * scale,
    )
  }

  rects({ section, page }: Leaf, span: TextSpan): DOMRect[] {
    const opened = this.opened.get(section)
    if (!opened) return []
    return opened.frame.rectsOf(span.start, span.end).flatMap((rect) => {
      const placed = this.toPage(opened, page, rect)
      const center = placed.left + placed.width / 2
      return center >= 0 && center <= this.size.width && placed.width > 0 ? placed : []
    })
  }

  textAt(leaf: Leaf, point: PagePoint): { offset: number; distance: number } | null {
    const opened = this.opened.get(leaf.section)
    if (!opened) return null
    const { x, y } = this.toFrame(opened, leaf.page, point)
    return opened.frame.nearestOffset(x, y, this.range(leaf))
  }

  textOf(section: number) {
    return this.opened.get(section)?.frame.index.text ?? ''
  }

  linkAt(leaf: Leaf, point: PagePoint): { anchor: Element; rect: DOMRect } | null {
    const opened = this.opened.get(leaf.section)
    if (!opened) return null
    const { x, y } = this.toFrame(opened, leaf.page, point)
    for (const anchor of opened.frame.body.querySelectorAll('a')) {
      for (const rect of anchor.getClientRects()) {
        if (x >= rect.left && x <= rect.right && y >= rect.top && y <= rect.bottom) {
          return { anchor, rect: this.toPage(opened, leaf.page, rect) }
        }
      }
    }
    return null
  }

  async paint(leaf: Leaf): Promise<HTMLCanvasElement> {
    const opened = await this.open(leaf.section)
    const canvas = document.createElement('canvas')
    canvas.width = this.size.width * PIXELS
    canvas.height = this.size.height * PIXELS
    const context = canvas.getContext('2d')!
    context.scale(PIXELS, PIXELS)
    context.fillStyle = this.fixed ? '#ffffff' : this.style.colors.background
    context.fillRect(0, 0, this.size.width, this.size.height)
    context.imageSmoothingQuality = 'high'

    const { frame, left, top, scale, width, height } = opened
    const pageImage = frame.document.querySelector<HTMLImageElement>('img[data-page-image]')
    if (pageImage) {
      context.drawImage(pageImage, left, top, width * scale, height * scale)
    } else {
      const chunk = Math.floor(leaf.page / PAGES_PER_IMAGE)
      const across = this.fixed ? 1 : PAGES_PER_IMAGE
      const origin = opened.rtl ? -(chunk + 1) * across + 1 : chunk * across
      const key = `${leaf.section}:${chunk}`
      let image = this.images.get(key)
      if (!image) {
        image = this.painter.draw(frame, { left: origin * width, width: across * width, height }, PIXELS * scale)
        this.images.set(key, image)
        image.catch(() => this.images.delete(key))
      }
      const drawn = await image.catch(() => null)
      if (!drawn) {
        context.fillStyle = this.fixed ? '#555' : this.style.colors.text
        context.font = '16px Georgia, serif'
        context.textAlign = 'center'
        context.fillText('This page cannot be shown in 3D.', this.size.width / 2, this.size.height / 2)
        return canvas
      }
      const position = (opened.rtl ? -leaf.page : leaf.page) - origin
      const pixels = PIXELS * scale
      context.drawImage(drawn, position * width * pixels, 0, width * pixels, height * pixels, left, top, width * scale, height * scale)
    }
    assertReadable(context)
    return canvas
  }
}

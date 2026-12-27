import { readerCss, verticalMargin, type Geometry } from './css'
import type { SectionFrame } from './frame'
import { PageTurnInput } from './input'
import { Renderer, prefersReducedMotion, type RendererContext } from './renderer'
import { anchorOffset, type ReaderStyle, type Target } from './types'

const MAX_LINE_WIDTH = 760
const COUNT_DELAY = 700
const SLIDE = { duration: 320, easing: 'cubic-bezier(0.25, 0.8, 0.3, 1)' }

type Motion = 'none' | 'forward' | 'back'

interface Page {
  frame: SectionFrame
  spreads: number
}

export function pageMargin(pageWidth: number, percent: number) {
  return Math.max(20, Math.round(Math.max((pageWidth * percent) / 100, (pageWidth - MAX_LINE_WIDTH) / 2)))
}

export class PagedRenderer extends Renderer {
  private readonly pages = new Map<number, Promise<Page>>()
  private readonly ready = new Set<SectionFrame>()
  private current: Page | null = null
  private spread = 0
  private token = 0
  private pending: Target | null = null
  private anchor: Target | null = null
  private geometry: Geometry
  private counts: (number | undefined)[] = []
  private countRun = 0
  private countTimer = 0
  private readonly input: PageTurnInput

  constructor(context: RendererContext, style: ReaderStyle) {
    super(context, style)
    this.geometry = this.readGeometry()
    this.input = new PageTurnInput(context.book.info.rtl, (direction) => {
      void (direction > 0 ? this.next() : this.previous())
    })
  }

  private readGeometry(): Geometry {
    const { clientWidth, clientHeight } = this.context.host
    const wide = clientWidth >= 900 && clientWidth > clientHeight * 1.15
    const columns = this.style.columns === 'two' || (this.style.columns === 'auto' && wide) ? 2 : 1
    const width = Math.max(200, clientWidth - (clientWidth % columns))
    const pageWidth = width / columns
    const margin = pageMargin(pageWidth, this.style.margin)
    return { mode: 'paged', width, height: Math.max(200, clientHeight), columns, margin, columnWidth: pageWidth - 2 * margin }
  }

  private async layout(frame: SectionFrame): Promise<number> {
    const { counts } = this
    const { width, height, margin, columns } = this.geometry
    const top = verticalMargin(height, this.style.verticalMargin) ?? 0
    const contentHeight = height - 2 * top
    frame.element.style.top = `${top}px`
    frame.setSize(width, contentHeight)
    await frame.applyCss(readerCss(this.style, { ...this.geometry, height: contentHeight }))
    const pages = Math.max(1, Math.round((frame.body.scrollWidth + 2 * margin) / (width / columns)))
    const spreads = Math.ceil(pages / columns)
    counts[frame.section] = spreads * columns
    return spreads
  }

  private open(section: number): Promise<Page> {
    let page = this.pages.get(section)
    if (!page) {
      page = this.createFrame(section).then(async (frame) => {
        this.input.attach(frame.document)
        const spreads = await this.layout(frame)
        this.ready.add(frame)
        this.decorate(frame)
        return { frame, spreads }
      })
      this.pages.set(section, page)
      page.catch(() => this.pages.delete(section))
    }
    return page
  }

  private evict(keep: (section: number) => boolean) {
    for (const [section, page] of this.pages) {
      if (keep(section)) continue
      this.pages.delete(section)
      page
        .then(({ frame }) => {
          this.ready.delete(frame)
          frame.destroy()
        })
        .catch(() => undefined)
    }
  }

  private isRtl(frame: SectionFrame) {
    return frame.document.defaultView!.getComputedStyle(frame.body).direction === 'rtl'
  }

  private spreadOf(frame: SectionFrame, rect: DOMRect, body = frame.body.getBoundingClientRect(), rtl = this.isRtl(frame)) {
    const { width, margin } = this.geometry
    const distance = rtl ? body.right - rect.right : rect.left - body.left
    return Math.max(0, Math.floor((distance + margin + 1) / width))
  }

  private resolve({ frame, spreads }: Page, target: Target): number {
    const last = spreads - 1
    if ('atEnd' in target) return last
    if ('page' in target) return Math.min(last, Math.floor(target.page / this.geometry.columns))
    if ('fraction' in target) return Math.min(last, Math.floor(target.fraction * spreads))
    if ('offset' in target && target.offset <= 0) return 0
    const rect = 'offset' in target ? frame.rectAt(target.offset) : frame.rectOfFragment(target.fragment)
    if (rect) return Math.min(last, this.spreadOf(frame, rect))
    return 'offset' in target ? last : 0
  }

  async goTo(target: Target, motion: Motion = 'none') {
    const token = ++this.token
    this.pending = target
    const busyTimer = this.startBusyTimer()
    try {
      const page = await this.open(target.section)
      if (token !== this.token || !this.alive) return
      this.pending = null
      this.display(page, this.resolve(page, target), motion)
      this.anchor = 'offset' in target ? target : this.anchorFromLocation()
    } finally {
      window.clearTimeout(busyTimer)
      if (token === this.token) {
        this.pending = null
        this.context.handlers.onBusy(false)
      }
    }
  }

  private anchorFromLocation(): Target | null {
    if (!this.location) return this.anchor
    return { section: this.location.section, offset: anchorOffset(this.location) }
  }

  private display(page: Page, spread: number, motion: Motion) {
    const previous = this.current
    const { width } = this.geometry
    const transition = prefersReducedMotion() || motion === 'none' ? 'none' : this.style.transition
    const { frame } = page
    this.current = page
    this.spread = spread
    frame.shift((this.isRtl(frame) ? 1 : -1) * spread * width, previous === page && transition === 'slide')
    frame.element.style.visibility = 'visible'
    if (transition === 'fade') frame.fadeIn()

    if (previous && previous !== page) {
      const leaving = previous.frame.element
      if (transition === 'slide') {
        const direction = (motion === 'forward') !== this.context.book.info.rtl ? 1 : -1
        frame.element.animate([{ transform: `translateX(${direction * width}px)` }, { transform: 'none' }], SLIDE)
        const exit = leaving.animate([{ transform: 'none' }, { transform: `translateX(${-direction * width}px)` }], SLIDE)
        exit.onfinish = () => {
          if (this.current !== previous) leaving.style.visibility = 'hidden'
        }
      } else {
        leaving.style.visibility = 'hidden'
      }
    }
    this.report()
    window.setTimeout(() => this.prepareNeighbours(), 60)
  }

  private prepareNeighbours() {
    if (!this.alive || !this.current || this.pending) return
    const { section } = this.current.frame
    this.evict((index) => Math.abs(index - section) <= 1)
    for (const index of [section + 1, section - 1]) {
      if (index >= 0 && index < this.context.book.sectionCount) this.open(index).catch(() => undefined)
    }
  }

  private report() {
    const { frame, spreads } = this.current!
    const body = frame.body.getBoundingClientRect()
    const rtl = this.isRtl(frame)
    const startOf = (spread: number) => frame.firstOffset((rect) => this.spreadOf(frame, rect, body, rtl) >= spread)
    const { columns } = this.geometry
    this.location = {
      section: frame.section,
      start: this.spread === 0 ? 0 : startOf(this.spread),
      end: this.spread + 1 < spreads ? startOf(this.spread + 1) : frame.index.length,
      page: this.spread * columns,
      pagesOnScreen: columns,
      atBookStart: frame.section === 0 && this.spread === 0,
      atBookEnd: frame.section === this.context.book.sectionCount - 1 && this.spread === spreads - 1,
    }
    this.context.handlers.onLocation(this.location)
    this.context.handlers.onPageCounts(this.pageCounts())
    this.scheduleCount()
  }

  async next() {
    if (!this.current || this.pending) return
    const { frame, spreads } = this.current
    if (this.spread + 1 < spreads) {
      this.display(this.current, this.spread + 1, 'forward')
      this.anchor = this.anchorFromLocation()
    } else if (frame.section + 1 < this.context.book.sectionCount) {
      await this.goTo({ section: frame.section + 1, offset: 0 }, 'forward')
    }
  }

  async previous() {
    if (!this.current || this.pending) return
    const { frame } = this.current
    if (this.spread > 0) {
      this.display(this.current, this.spread - 1, 'back')
      this.anchor = this.anchorFromLocation()
    } else if (frame.section > 0) {
      await this.goTo({ section: frame.section - 1, atEnd: true }, 'back')
    }
  }

  async restyle(style: ReaderStyle) {
    this.style = style
    await this.relayout()
  }

  async resize() {
    const next = this.readGeometry()
    const { width, height, columns } = this.geometry
    if (next.width === width && next.height === height && next.columns === columns) return
    await this.relayout()
  }

  private async relayout() {
    this.geometry = this.readGeometry()
    this.counts = []
    this.countRun++
    const { current } = this
    const section = current?.frame.section
    this.evict((index) => index === section)
    if (current) {
      this.pages.set(
        current.frame.section,
        this.layout(current.frame).then((spreads) => {
          current.spreads = spreads
          this.placeNotes(current.frame)
          return current
        }),
      )
    }
    const target = this.pending ?? this.anchor
    if (target) await this.goTo(target)
  }

  pageCounts() {
    return this.estimateCounts(this.counts, this.geometry.columns)
  }

  pageInSection(section: number, offset: number) {
    if (this.current?.frame.section === section) {
      const rect = offset > 0 ? this.current.frame.rectAt(offset) : null
      return rect ? this.spreadOf(this.current.frame, rect) * this.geometry.columns : 0
    }
    return super.pageInSection(section, offset)
  }

  private scheduleCount() {
    window.clearTimeout(this.countTimer)
    this.countTimer = window.setTimeout(() => void this.countPages(), COUNT_DELAY)
  }

  private async countPages() {
    const run = ++this.countRun
    const isStale = () => run !== this.countRun || !this.alive
    for (let section = 0; section < this.context.book.sectionCount; section++) {
      if (this.counts[section] || this.pages.has(section)) continue
      const frame = await this.createFrame(section).catch(() => null)
      if (!frame) continue
      if (!isStale()) await this.layout(frame)
      frame.destroy()
      if (isStale()) return
      this.context.handlers.onPageCounts(this.pageCounts())
    }
  }

  protected loadedFrames() {
    return Array.from(this.ready)
  }

  protected placeNotes(frame: SectionFrame) {
    const { width, columns, margin } = this.geometry
    const pageWidth = width / columns
    frame.placeNotes((rect, body) => {
      const column = Math.floor((rect.left - body.left + margin + 1) / pageWidth)
      return { left: column * pageWidth + margin - 18, top: rect.top - body.top + rect.height / 2 - 6 }
    })
  }

  destroy() {
    window.clearTimeout(this.countTimer)
    super.destroy()
  }
}

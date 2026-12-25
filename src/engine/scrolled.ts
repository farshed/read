import { readerCss, type Geometry } from './css'
import type { SectionFrame } from './frame'
import { pageMargin } from './paged'
import { Renderer, prefersReducedMotion, type RendererContext } from './renderer'
import type { ReaderStyle, Target } from './types'

const PIXELS_PER_CHARACTER = 0.4
const TOP_GAP = 8

interface Slot {
  element: HTMLDivElement
  height: number
  frame: SectionFrame | null
  loading: Promise<SectionFrame> | null
}

export class ScrolledRenderer extends Renderer {
  private readonly scroller = document.createElement('div')
  private readonly slots: Slot[]
  private readonly observer: ResizeObserver
  private geometry: Geometry
  private token = 0
  private pending: Target | null = null
  private anchor: Target | null = null
  private reportTimer = 0
  private ticking = false

  constructor(context: RendererContext, style: ReaderStyle) {
    super(context, style)
    this.geometry = this.readGeometry()
    this.scroller.className = 'section-scroller'
    this.slots = context.lengths.map((length) => {
      const element = document.createElement('div')
      element.className = 'section-slot'
      const height = Math.max(160, Math.round(length * PIXELS_PER_CHARACTER))
      element.style.height = `${height}px`
      return { element, height, frame: null, loading: null }
    })
    this.scroller.append(...this.slots.map((slot) => slot.element))
    context.host.append(this.scroller)
    this.scroller.addEventListener('scroll', () => this.onScroll(), { passive: true })
    this.observer = new ResizeObserver(() => {
      for (const slot of this.slots) if (slot.frame) this.fit(slot, slot.frame)
    })
  }

  private readGeometry(): Geometry {
    const { clientWidth, clientHeight } = this.context.host
    const width = Math.max(200, clientWidth)
    const margin = pageMargin(width, this.style.margin)
    return { mode: 'scroll', width, height: Math.max(200, clientHeight), columns: 1, margin, columnWidth: width - 2 * margin }
  }

  private topOf(section: number) {
    let top = 0
    for (let index = 0; index < section; index++) top += this.slots[index].height
    return top
  }

  private fit(slot: Slot, frame: SectionFrame) {
    const height = Math.max(40, Math.ceil(frame.document.documentElement.getBoundingClientRect().height))
    const delta = height - slot.height
    if (!delta && frame.element.style.height === `${height}px`) return
    const above = this.topOf(this.slots.indexOf(slot)) + slot.height <= this.scroller.scrollTop
    slot.height = height
    slot.element.style.height = `${height}px`
    frame.setSize(this.geometry.width, height)
    if (above) this.scroller.scrollTop += delta
  }

  private async layout(slot: Slot, frame: SectionFrame) {
    frame.setSize(this.geometry.width, slot.height)
    await frame.applyCss(readerCss(this.style, this.geometry))
    if (!this.alive || !frame.element.isConnected) return
    this.fit(slot, frame)
    this.decorate(frame)
  }

  private load(section: number): Promise<SectionFrame> {
    const slot = this.slots[section]
    slot.loading ??= this.createFrame(section, slot.element).then(async (frame) => {
      slot.frame = frame
      await this.layout(slot, frame)
      if (!this.alive) return frame
      frame.element.style.visibility = 'visible'
      this.observer.observe(frame.body)
      return frame
    })
    slot.loading.catch(() => {
      slot.loading = null
    })
    return slot.loading
  }

  private unload(slot: Slot) {
    if (!slot.frame) return
    this.observer.unobserve(slot.frame.body)
    slot.frame.destroy()
    slot.frame = null
    slot.loading = null
  }

  private loadVisible() {
    const { scrollTop } = this.scroller
    const { height } = this.geometry
    let top = 0
    this.slots.forEach((slot, section) => {
      const bottom = top + slot.height
      if (bottom > scrollTop - height * 1.5 && top < scrollTop + height * 2.5) this.load(section).catch(() => undefined)
      else if (bottom < scrollTop - height * 6 || top > scrollTop + height * 7) this.unload(slot)
      top = bottom
    })
  }

  private onScroll() {
    if (this.ticking) return
    this.ticking = true
    requestAnimationFrame(() => {
      this.ticking = false
      if (!this.alive || this.pending) return
      this.loadVisible()
      window.clearTimeout(this.reportTimer)
      this.reportTimer = window.setTimeout(() => void this.report(), 100)
    })
  }

  private async report() {
    const section = this.sectionAt(this.scroller.scrollTop + TOP_GAP)
    const frame = await this.load(section)
    if (!this.alive || this.pending || section !== this.sectionAt(this.scroller.scrollTop + TOP_GAP)) return
    const { scrollTop, scrollHeight } = this.scroller
    const top = scrollTop - this.topOf(section)
    const bottom = top + this.geometry.height
    const start = top <= TOP_GAP ? 0 : frame.firstOffset((rect) => rect.bottom > top + TOP_GAP + 4)
    const end = this.slots[section].height <= bottom ? frame.index.length : frame.firstOffset((rect) => rect.top >= bottom)
    this.location = {
      section,
      start,
      end,
      page: this.pageInSection(section, start),
      pagesOnScreen: 1,
      atBookStart: scrollTop <= 0,
      atBookEnd: scrollTop + this.geometry.height >= scrollHeight - 4,
    }
    this.anchor = { section, offset: start }
    this.context.handlers.onLocation(this.location)
    this.context.handlers.onPageCounts(this.pageCounts())
  }

  private sectionAt(position: number) {
    let top = 0
    for (let section = 0; section < this.slots.length; section++) {
      top += this.slots[section].height
      if (top > position) return section
    }
    return this.slots.length - 1
  }

  private resolve(section: number, frame: SectionFrame, target: Target): number {
    const { height } = this.slots[section]
    if ('atEnd' in target) return Math.max(0, height - this.geometry.height)
    if ('fraction' in target) return height * target.fraction
    if ('page' in target) return height * (target.page / (this.pageCounts()[section] || 1))
    if ('offset' in target && target.offset <= 0) return 0
    const rect = 'offset' in target ? frame.rectAt(target.offset) : frame.rectOfFragment(target.fragment)
    return rect ? Math.max(0, rect.top - TOP_GAP) : 0
  }

  async goTo(target: Target) {
    const token = ++this.token
    this.pending = target
    const busyTimer = this.startBusyTimer()
    try {
      const frame = await this.load(target.section)
      if (token !== this.token || !this.alive) return
      this.scroller.scrollTop = this.topOf(target.section) + this.resolve(target.section, frame, target)
    } finally {
      window.clearTimeout(busyTimer)
      if (token === this.token) {
        this.pending = null
        this.context.handlers.onBusy(false)
      }
    }
    this.loadVisible()
    await this.report()
  }

  scrollBy(distance: number) {
    this.scroller.scrollBy({ top: distance, behavior: prefersReducedMotion() ? 'auto' : 'smooth' })
  }

  async next() {
    this.scrollBy(this.geometry.height - 56)
  }

  async previous() {
    this.scrollBy(56 - this.geometry.height)
  }

  async restyle(style: ReaderStyle) {
    this.style = style
    await this.relayout()
  }

  async resize() {
    const next = this.readGeometry()
    if (next.width === this.geometry.width && next.height === this.geometry.height) return
    await this.relayout()
  }

  private async relayout() {
    this.geometry = this.readGeometry()
    const target = this.pending ?? this.anchor
    this.pending = target
    const token = ++this.token
    await Promise.all(this.slots.map((slot) => slot.frame && this.layout(slot, slot.frame)))
    if (token === this.token && target && this.alive) await this.goTo(target)
  }

  protected loadedFrames() {
    return this.slots.flatMap((slot) => slot.frame ?? [])
  }

  protected placeNotes(frame: SectionFrame) {
    const left = this.geometry.margin - 18
    frame.placeNotes((rect, body) => ({ left, top: rect.top - body.top + rect.height / 2 - 6 }))
  }

  destroy() {
    window.clearTimeout(this.reportTimer)
    this.observer.disconnect()
    super.destroy()
  }
}

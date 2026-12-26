import { readerCss, type Geometry } from './css'
import type { SectionFrame } from './frame'
import { PageTurnInput } from './input'
import { Renderer, prefersReducedMotion, type RendererContext } from './renderer'
import type { ReaderStyle, Target } from './types'

interface FixedPage {
  frame: SectionFrame
  width: number
  height: number
}

export function pairPages(sides: ('left' | 'right' | 'center' | undefined)[], rtl: boolean): number[][] {
  const first = rtl ? 'right' : 'left'
  const second = rtl ? 'left' : 'right'
  const spreads: number[][] = []
  let waiting: number | null = null
  const flush = () => {
    if (waiting !== null) spreads.push([waiting])
    waiting = null
  }
  sides.forEach((declared, index) => {
    const side = declared ?? (index === 0 ? second : waiting === null ? first : second)
    if (side === 'center') {
      flush()
      spreads.push([index])
    } else if (side === first) {
      flush()
      waiting = index
    } else {
      spreads.push(waiting === null ? [index] : [waiting, index])
      waiting = null
    }
  })
  flush()
  return spreads
}

export function naturalSize(frame: SectionFrame): { width: number; height: number } {
  const content = frame.document.querySelector('meta[name=viewport]')?.getAttribute('content') ?? ''
  const read = (name: string) => Number(new RegExp(`(?:^|[,;\\s])${name}\\s*=\\s*([\\d.]+)`).exec(content)?.[1])
  const width = read('width')
  const height = read('height')
  if (width && height) return { width, height }
  const viewBox = frame.document.querySelector('svg')?.getAttribute('viewBox')?.trim().split(/[\s,]+/).map(Number)
  if (viewBox?.[2] && viewBox[3]) return { width: viewBox[2], height: viewBox[3] }
  const image = frame.document.querySelector('img')
  if (image?.naturalWidth) return { width: image.naturalWidth, height: image.naturalHeight }
  return { width: 768, height: 1024 }
}

export class FixedRenderer extends Renderer {
  private readonly pages = new Map<number, Promise<FixedPage>>()
  private loaded = new Map<number, FixedPage>()
  private spreads: number[][] = []
  private spread = -1
  private token = 0
  private pending: Target | null = null
  private zoomLevel = 1
  private readonly input: PageTurnInput

  constructor(context: RendererContext, style: ReaderStyle) {
    super(context, style)
    this.spreads = this.buildSpreads()
    this.input = new PageTurnInput(
      context.book.info.rtl,
      (direction) => void (direction > 0 ? this.next() : this.previous()),
      () => this.zoomLevel === 1,
    )
  }

  private buildSpreads() {
    const { host, book } = this.context
    const { columns } = this.style
    const double = columns === 'two' || (columns === 'auto' && host.clientWidth > host.clientHeight)
    if (!double) return book.info.spine.map((_, index) => [index])
    return pairPages(book.info.spine.map((item) => item.spread), book.info.rtl)
  }

  private open(section: number): Promise<FixedPage> {
    let page = this.pages.get(section)
    if (!page) {
      page = this.createFrame(section).then(async (frame) => {
        const size = naturalSize(frame)
        const geometry: Geometry = { mode: 'fixed', ...size, columns: 1, margin: 0, columnWidth: size.width }
        this.input.attach(frame.document)
        frame.setSize(size.width, size.height)
        await frame.applyCss(readerCss(this.style, geometry))
        const opened = { frame, ...size }
        this.loaded.set(section, opened)
        this.decorate(frame)
        return opened
      })
      this.pages.set(section, page)
      page.catch(() => this.pages.delete(section))
    }
    return page
  }

  private place(pages: FixedPage[]) {
    const { clientWidth, clientHeight } = this.context.host
    const ordered = this.context.book.info.rtl ? [...pages].reverse() : pages
    const height = Math.max(...ordered.map((page) => page.height))
    const widths = ordered.map((page) => (page.width * height) / page.height)
    const total = widths.reduce((sum, width) => sum + width, 0)
    const scale = Math.min(clientWidth / total, clientHeight / height) * this.zoomLevel
    let left = Math.max(0, (clientWidth - total * scale) / 2)
    ordered.forEach((page, index) => {
      const { style } = page.frame.element
      style.transformOrigin = '0 0'
      style.left = `${left}px`
      style.top = `${Math.max(0, (clientHeight - height * scale) / 2)}px`
      style.transform = `scale(${(height * scale) / page.height})`
      style.visibility = 'visible'
      left += widths[index] * scale
    })
  }

  async goTo(target: Target, animate = false) {
    const token = ++this.token
    this.pending = target
    const busyTimer = this.startBusyTimer()
    try {
      const index = Math.max(0, this.spreads.findIndex((sections) => sections.includes(target.section)))
      const sections = this.spreads[index]
      const pages = await Promise.all(sections.map((section) => this.open(section)))
      if (token !== this.token || !this.alive) return
      this.spread = index
      for (const [section, page] of this.loaded) {
        if (!sections.includes(section)) page.frame.element.style.visibility = 'hidden'
      }
      if (this.location && !sections.includes(this.location.section)) this.context.host.scrollTo(0, 0)
      this.place(pages)
      if (animate && this.style.transition !== 'none' && !prefersReducedMotion()) {
        for (const page of pages) page.frame.element.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 200 })
      }
      this.location = {
        section: sections[0],
        start: 0,
        end: pages[0].frame.index.length,
        page: 0,
        pagesOnScreen: sections.length,
        atBookStart: index === 0,
        atBookEnd: index === this.spreads.length - 1,
      }
      this.context.handlers.onLocation(this.location)
      this.context.handlers.onPageCounts(this.pageCounts())
      window.setTimeout(() => this.prepareNeighbours(), 60)
    } finally {
      window.clearTimeout(busyTimer)
      if (token === this.token) {
        this.pending = null
        this.context.handlers.onBusy(false)
      }
    }
  }

  zoom = (step: -1 | 0 | 1) => {
    const { host } = this.context
    const previous = this.zoomLevel
    this.zoomLevel = step ? Math.max(1, Math.min(4, previous * (step > 0 ? 1.25 : 0.8))) : 1
    if (Math.abs(this.zoomLevel - 1) < 0.05) this.zoomLevel = 1
    const ratio = this.zoomLevel / previous
    const x = host.scrollLeft + host.clientWidth / 2
    const y = host.scrollTop + host.clientHeight / 2
    host.style.overflow = this.zoomLevel > 1 ? 'auto' : ''
    const visible = (this.spreads[this.spread] ?? []).flatMap((section) => this.loaded.get(section) ?? [])
    if (visible.length) this.place(visible)
    host.scrollTo(x * ratio - host.clientWidth / 2, y * ratio - host.clientHeight / 2)
    return true
  }

  private prepareNeighbours() {
    if (!this.alive || this.pending) return
    const nearby = new Set([this.spread - 1, this.spread, this.spread + 1].flatMap((index) => this.spreads[index] ?? []))
    for (const [section, page] of this.loaded) {
      if (nearby.has(section)) continue
      page.frame.destroy()
      this.loaded.delete(section)
      this.pages.delete(section)
    }
    for (const section of nearby) this.open(section).catch(() => undefined)
  }

  private async turn(step: 1 | -1) {
    const sections = this.spreads[this.spread + step]
    if (this.pending || !sections) return
    await this.goTo({ section: sections[0], offset: 0 }, true)
  }

  next() {
    return this.turn(1)
  }

  previous() {
    return this.turn(-1)
  }

  async restyle(style: ReaderStyle) {
    this.style = style
    await this.resize()
  }

  async resize() {
    this.spreads = this.buildSpreads()
    const section = this.pending?.section ?? this.location?.section
    if (section !== undefined) await this.goTo({ section, offset: 0 })
  }

  pageCounts() {
    return this.context.lengths.map(() => 1)
  }

  pageInSection() {
    return 0
  }

  protected loadedFrames() {
    return Array.from(this.loaded.values(), (page) => page.frame)
  }

  protected placeNotes(frame: SectionFrame) {
    frame.placeNotes((rect, body) => ({
      left: Math.max(2, rect.left - body.left - 16),
      top: rect.top - body.top + rect.height / 2 - 6,
    }))
  }

  destroy() {
    this.context.host.style.overflow = ''
    super.destroy()
  }
}

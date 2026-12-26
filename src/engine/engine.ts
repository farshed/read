import type { BookSource } from '../books/source'
import type { Highlight } from '../types'
import { Book3dRenderer } from '../book3d/renderer'
import { FixedRenderer } from './fixed'
import { PagedRenderer } from './paged'
import type { Mark, Renderer, RendererContext } from './renderer'
import { ScrolledRenderer } from './scrolled'
import { anchorOffset, type EngineHandlers, type MarkName, type ReaderStyle, type Target } from './types'

export class ReaderEngine {
  private renderer: Renderer
  private readonly context: RendererContext
  private readonly observer: ResizeObserver
  private highlights: Highlight[] = []
  private readonly marks = new Map<MarkName, Mark | null>()
  private resizeTimer = 0
  private destroyed = false
  private bookmarked = false

  constructor(
    host: HTMLElement,
    readonly book: BookSource,
    lengths: number[],
    private style: ReaderStyle,
    handlers: EngineHandlers,
  ) {
    this.context = { host, book, lengths, handlers }
    this.renderer = this.createRenderer()
    this.observer = new ResizeObserver(() => {
      window.clearTimeout(this.resizeTimer)
      this.resizeTimer = window.setTimeout(() => void this.run((renderer) => renderer.resize()), 80)
    })
    this.observer.observe(host)
  }

  private createRenderer(): Renderer {
    if (this.style.layout === 'book') return new Book3dRenderer(this.context, this.style)
    if (this.book.info.fixedLayout) return new FixedRenderer(this.context, this.style)
    return this.style.layout === 'scroll'
      ? new ScrolledRenderer(this.context, this.style)
      : new PagedRenderer(this.context, this.style)
  }

  get location() {
    return this.renderer.location
  }

  private async run(action: (renderer: Renderer) => Promise<void>) {
    const { renderer } = this
    try {
      await action(renderer)
    } catch (error) {
      if (this.destroyed || renderer !== this.renderer) return
      console.error(error)
      this.context.handlers.onError(error)
    }
  }

  goTo(target: Target) {
    return this.run((renderer) => renderer.goTo(target))
  }

  next() {
    return this.run((renderer) => renderer.next())
  }

  previous() {
    return this.run((renderer) => renderer.previous())
  }

  scrollLines(direction: 1 | -1): boolean {
    if (!(this.renderer instanceof ScrolledRenderer)) return false
    this.renderer.scrollBy(direction * 90)
    return true
  }

  async setStyle(style: ReaderStyle) {
    if (JSON.stringify(style) === JSON.stringify(this.style)) return
    const modeOf = ({ layout }: ReaderStyle) => (this.book.info.fixedLayout && layout !== 'book' ? 'fixed' : layout)
    const modeChanged = modeOf(style) !== modeOf(this.style)
    this.style = style
    if (!modeChanged) return this.run((renderer) => renderer.restyle(style))
    const { location } = this.renderer
    this.renderer.destroy()
    this.renderer = this.createRenderer()
    this.renderer.setHighlights(this.highlights)
    this.renderer.setBookmarked(this.bookmarked)
    for (const [name, mark] of this.marks) this.renderer.setMark(name, mark)
    await this.goTo({ section: location?.section ?? 0, offset: location ? anchorOffset(location) : 0 })
  }

  setHighlights(highlights: Highlight[]) {
    this.highlights = highlights
    this.renderer.setHighlights(highlights)
  }

  setMark(name: MarkName, mark: Mark | null) {
    this.marks.set(name, mark)
    this.renderer.setMark(name, mark)
  }

  setBookmarked(bookmarked: boolean) {
    this.bookmarked = bookmarked
    this.renderer.setBookmarked(bookmarked)
  }

  zoom(step: -1 | 0 | 1) {
    return this.renderer.zoom(step)
  }

  clearSelection() {
    this.renderer.clearSelection()
  }

  pageNumber(section: number, offset: number): number {
    const counts = this.renderer.pageCounts()
    let page = 1
    for (let index = 0; index < section; index++) page += counts[index] ?? 0
    return page + this.renderer.pageInSection(section, offset)
  }

  destroy() {
    this.destroyed = true
    window.clearTimeout(this.resizeTimer)
    this.observer.disconnect()
    this.renderer.destroy()
  }
}

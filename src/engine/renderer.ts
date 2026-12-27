import type { BookSource } from '../books/source'
import type { Highlight } from '../types'
import { SectionFrame } from './frame'
import type { EngineHandlers, MarkName, ReaderStyle, ReadingLocation, Target } from './types'

const DEFAULT_CHARS_PER_PAGE = 1200

export interface Mark {
  section: number
  start: number
  end: number
}

export interface RendererContext {
  host: HTMLElement
  book: BookSource
  lengths: number[]
  handlers: EngineHandlers
}

export function prefersReducedMotion() {
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

export abstract class Renderer {
  location: ReadingLocation | null = null
  protected alive = true
  protected highlights: Highlight[] = []
  protected readonly marks = new Map<MarkName, Mark | null>()

  constructor(
    protected readonly context: RendererContext,
    protected style: ReaderStyle,
  ) {}

  abstract goTo(target: Target): Promise<void>
  abstract next(): Promise<void>
  abstract previous(): Promise<void>
  abstract restyle(style: ReaderStyle): Promise<void>
  abstract resize(): Promise<void>
  protected abstract loadedFrames(): SectionFrame[]
  protected abstract placeNotes(frame: SectionFrame): void

  zoom: (step: -1 | 0 | 1) => boolean = () => false

  setBookmarked: (bookmarked: boolean) => void = () => undefined

  pageCounts(): number[] {
    return this.estimateCounts([], 1)
  }

  pageInSection(section: number, offset: number): number {
    const length = this.context.lengths[section] || 1
    const count = this.pageCounts()[section] ?? 1
    return Math.min(count - 1, Math.floor((offset / length) * count))
  }

  protected estimateCounts(known: (number | undefined)[], step: number): number[] {
    const { lengths } = this.context
    let pages = 0
    let characters = 0
    known.forEach((count, section) => {
      if (!count) return
      pages += count
      characters += lengths[section] ?? 0
    })
    const perPage = characters > 2000 ? characters / pages : DEFAULT_CHARS_PER_PAGE
    return lengths.map((length, section) => known[section] ?? Math.max(1, Math.ceil(length / perPage / step)) * step)
  }

  protected async createFrame(section: number, host = this.context.host): Promise<SectionFrame> {
    const { book, handlers } = this.context
    const html = await book.sectionHtml(section)
    const frame = await SectionFrame.load(host, section, html, handlers, book.info.language)
    await book.prepareFonts?.(frame.document)
    if (!this.alive) frame.destroy()
    return frame
  }

  protected startBusyTimer() {
    return window.setTimeout(() => {
      if (this.alive) this.context.handlers.onBusy(true)
    }, 250)
  }

  protected decorate(frame: SectionFrame) {
    frame.setHighlights(this.highlights.filter((highlight) => highlight.section === frame.section))
    for (const [name, mark] of this.marks) frame.setMark(name, mark?.section === frame.section ? mark : null)
    this.placeNotes(frame)
  }

  setHighlights(highlights: Highlight[]) {
    this.highlights = highlights
    for (const frame of this.loadedFrames()) this.decorate(frame)
  }

  setMark(name: MarkName, mark: Mark | null) {
    this.marks.set(name, mark)
    for (const frame of this.loadedFrames()) frame.setMark(name, mark?.section === frame.section ? mark : null)
  }

  clearSelection() {
    for (const frame of this.loadedFrames()) frame.clearSelection()
  }

  destroy() {
    this.alive = false
    this.context.host.replaceChildren()
  }
}

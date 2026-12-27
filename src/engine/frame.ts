import type { BookSource } from '../books/source'
import type { Highlight } from '../types'
import { TextIndex, findElement } from '../epub/text'
import { HIGHLIGHT_COLORS, type FrameHandlers, type MarkName } from './types'

const FONT_TIMEOUT = 2000
const FLOW_ALIGNMENTS = new Set(['start', 'left', 'justify', '-webkit-auto'])

type FrameWindow = Window & typeof globalThis

export type NotePlacement = (rect: DOMRect, body: DOMRect) => { left: number; top: number }

export class SectionFrame {
  readonly element: HTMLIFrameElement
  document!: Document
  body!: HTMLElement
  index!: TextIndex
  private window!: FrameWindow
  private styleElement!: HTMLStyleElement
  private noteLayer!: HTMLElement
  private highlights: Highlight[] = []
  private pressing = false
  private selectionTimer = 0
  private handlers!: FrameHandlers

  private constructor(readonly section: number) {
    this.element = document.createElement('iframe')
    this.element.className = 'section-frame'
    this.element.title = 'Book page'
    this.element.setAttribute('sandbox', 'allow-same-origin allow-scripts')
    this.element.style.visibility = 'hidden'
  }

  static async load(host: HTMLElement, section: number, book: BookSource, options: { handlers?: FrameHandlers; signal?: AbortSignal }) {
    const { handlers, signal } = options
    const html = await book.sectionHtml(section)
    signal?.throwIfAborted()
    const frame = new SectionFrame(section)
    const loaded = new Promise<void>((resolve, reject) => {
      const abort = () => {
        frame.element.remove()
        reject(signal?.reason)
      }
      signal?.addEventListener('abort', abort, { once: true })
      frame.element.addEventListener('load', () => {
        signal?.removeEventListener('abort', abort)
        resolve()
      }, { once: true })
    })
    frame.element.srcdoc = html
    host.append(frame.element)
    await loaded
    frame.attach(book.info.language)
    if (handlers) {
      frame.handlers = handlers
      frame.listen()
    }
    await book.prepareFonts?.(frame.document)
    return frame
  }

  private attach(language?: string) {
    this.window = this.element.contentWindow as FrameWindow
    this.document = this.element.contentDocument!
    this.body = this.document.body
    const root = this.document.documentElement
    if (!root.lang) root.lang = root.getAttribute('xml:lang') ?? language ?? ''
    for (const element of this.body.querySelectorAll<HTMLElement>('p, li, dd, blockquote, div')) {
      if (FLOW_ALIGNMENTS.has(this.window.getComputedStyle(element).textAlign)) element.dataset.flow = ''
    }
    this.styleElement = this.document.createElement('style')
    this.document.head.append(this.styleElement)
    this.noteLayer = this.document.createElement('div')
    this.noteLayer.style.cssText = 'position:absolute;top:0;left:0;width:0;height:0;user-select:none'
    root.append(this.noteLayer)
    this.index = new TextIndex(this.body)
  }

  destroy() {
    window.clearTimeout(this.selectionTimer)
    this.element.remove()
  }

  async applyCss(css: string) {
    if (this.styleElement.textContent !== css) this.styleElement.textContent = css
    void this.body.offsetHeight
    await Promise.race([
      this.document.fonts.ready,
      new Promise((resolve) => window.setTimeout(resolve, FONT_TIMEOUT)),
    ])
  }

  setSize(width: number, height: number) {
    this.element.style.width = `${width}px`
    this.element.style.height = `${height}px`
  }

  shift(x: number, animate: boolean) {
    const transform = x ? `translateX(${x}px)` : 'none'
    for (const element of [this.body, this.noteLayer]) {
      element.style.setProperty('transition', animate ? 'transform 320ms cubic-bezier(0.25, 0.8, 0.3, 1)' : 'none', 'important')
      element.style.setProperty('transform', transform, 'important')
    }
  }

  fadeIn() {
    this.body.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 220, easing: 'ease-out' })
  }

  rectAt(offset: number): DOMRect | null {
    const { nodes } = this.index
    if (!nodes.length || offset >= this.index.length) return null
    let { index, local } = this.index.locate(offset)
    const range = this.document.createRange()
    for (; index < nodes.length; index++, local = 0) {
      const node = nodes[index]
      if (!/\S/.test(node.data.slice(local))) continue
      range.selectNodeContents(node)
      if (!range.getClientRects().length) continue
      for (; local < node.length; local++) {
        if (/\s/.test(node.data[local])) continue
        range.setStart(node, local)
        range.setEnd(node, local + 1)
        const rect = range.getClientRects()[0]
        if (rect && (rect.width || rect.height)) return rect
      }
    }
    return null
  }

  rectsOf(start: number, end: number): DOMRect[] {
    return Array.from(this.index.range(start, end)?.getClientRects() ?? [])
  }

  nearestOffset(x: number, y: number, span: { start: number; end: number }): { offset: number; distance: number } | null {
    const distanceTo = (start: number, end: number) => {
      let nearest = Infinity
      for (const rect of this.rectsOf(start, end)) {
        if (!rect.width) continue
        const across = Math.max(rect.left - x, x - rect.right, 0)
        const down = Math.max(rect.top - y, y - rect.bottom, 0)
        nearest = Math.min(nearest, across + down * 4)
      }
      return nearest
    }
    let best = { start: 0, end: 0, distance: Infinity }
    const { nodes, starts } = this.index
    for (let index = this.index.locate(span.start).index; index < nodes.length && starts[index] < span.end; index++) {
      const start = Math.max(span.start, starts[index])
      const end = Math.min(span.end, starts[index] + nodes[index].length)
      const distance = end > start ? distanceTo(start, end) : Infinity
      if (distance < best.distance) best = { start, end, distance }
    }
    if (best.distance === Infinity) return null
    let { start, end } = best
    while (end - start > 1) {
      const middle = (start + end) >> 1
      if (distanceTo(start, middle) <= distanceTo(middle, end)) end = middle
      else start = middle
    }
    return { offset: start, distance: best.distance }
  }

  firstOffset(matches: (rect: DOMRect) => boolean): number {
    let low = 0
    let high = this.index.length
    while (low < high) {
      const middle = (low + high) >> 1
      const rect = this.rectAt(middle)
      if (!rect || matches(rect)) high = middle
      else low = middle + 1
    }
    return low
  }

  rectOfFragment(fragment: string): DOMRect | null {
    const element = findElement(this.document, fragment)
    if (!element) return null
    const rect = element.getClientRects()[0]
    return rect ?? this.rectAt(this.index.offsetOfElement(element))
  }

  offsetOfFragment(fragment: string): number | null {
    const element = findElement(this.document, fragment)
    return element && this.index.offsetOfElement(element)
  }

  toClient(rect: DOMRect): DOMRect {
    const outer = this.element.getBoundingClientRect()
    const scale = outer.width / (this.element.offsetWidth || 1)
    return new DOMRect(outer.left + rect.left * scale, outer.top + rect.top * scale, rect.width * scale, rect.height * scale)
  }

  setHighlights(highlights: Highlight[]) {
    this.highlights = highlights
    for (const color of HIGHLIGHT_COLORS) {
      this.paint(`mark-${color}`, highlights.filter((highlight) => highlight.color === color))
    }
  }

  setMark(name: MarkName, span: { start: number; end: number } | null) {
    this.paint(name, span ? [span] : [], 1)
  }

  private paint(name: string, spans: { start: number; end: number }[], priority = 0) {
    const registry = this.window.CSS.highlights
    if (!registry) return
    const ranges = spans.map((span) => this.index.range(span.start, span.end)).filter((range) => range !== null)
    if (!ranges.length) {
      registry.delete(name)
      return
    }
    const highlight = new this.window.Highlight(...ranges)
    highlight.priority = priority
    registry.set(name, highlight)
  }

  placeNotes(place: NotePlacement) {
    const body = this.body.getBoundingClientRect()
    this.noteLayer.replaceChildren()
    for (const highlight of this.highlights) {
      const rect = highlight.note && this.rectAt(highlight.start)
      if (!rect) continue
      const { left, top } = place(rect, body)
      const marker = this.document.createElement('div')
      marker.className = 'reader-note'
      marker.dataset.color = highlight.color
      marker.dataset.id = highlight.id
      marker.title = highlight.note
      marker.style.left = `${left}px`
      marker.style.top = `${top}px`
      this.noteLayer.append(marker)
    }
  }

  clearSelection() {
    this.window.getSelection()?.removeAllRanges()
  }

  private visibleBounds(range: Range): DOMRect {
    const host = this.element.parentElement!.getBoundingClientRect()
    const rects = Array.from(range.getClientRects(), (rect) => this.toClient(rect)).filter(
      (rect) => rect.right > host.left && rect.left < host.right && rect.width > 0,
    )
    if (!rects.length) return this.toClient(range.getBoundingClientRect())
    const left = Math.min(...rects.map((rect) => rect.left))
    const top = Math.min(...rects.map((rect) => rect.top))
    const right = Math.max(...rects.map((rect) => rect.right))
    const bottom = Math.max(...rects.map((rect) => rect.bottom))
    return new DOMRect(left, top, right - left, bottom - top)
  }

  private reportSelection() {
    const selection = this.window.getSelection()
    if (!selection || selection.isCollapsed || !selection.rangeCount) {
      this.handlers.onSelection(null)
      return
    }
    const range = selection.getRangeAt(0)
    if (!this.body.contains(range.commonAncestorContainer)) return
    let start = this.index.offsetOf(range.startContainer, range.startOffset)
    let end = this.index.offsetOf(range.endContainer, range.endOffset)
    const raw = this.index.text.slice(start, end)
    start += raw.length - raw.trimStart().length
    end -= raw.length - raw.trimEnd().length
    if (end <= start) {
      this.handlers.onSelection(null)
      return
    }
    const text = selection.toString().replace(/\s*\n\s*/g, '\n').trim()
    this.handlers.onSelection({ section: this.section, start, end, text, rect: this.visibleBounds(range) })
  }

  private scheduleSelection(delay: number) {
    window.clearTimeout(this.selectionTimer)
    this.selectionTimer = window.setTimeout(() => this.reportSelection(), delay)
  }

  private hitHighlight(x: number, y: number): Highlight | undefined {
    return this.highlights.find((highlight) => {
      const range = this.index.range(highlight.start, highlight.end)
      return (
        range &&
        Array.from(range.getClientRects()).some(
          (rect) => x >= rect.left && x <= rect.right && y >= rect.top && y <= rect.bottom,
        )
      )
    })
  }

  private rectOfHighlight(highlight: Highlight): DOMRect {
    const range = this.index.range(highlight.start, highlight.end)
    return range ? this.visibleBounds(range) : new DOMRect()
  }

  private listen() {
    const doc = this.document
    doc.addEventListener('pointerdown', () => {
      this.pressing = true
      this.handlers.onPointerDown()
    })
    const release = () => {
      this.pressing = false
      this.scheduleSelection(20)
    }
    doc.addEventListener('pointerup', release)
    doc.addEventListener('pointercancel', release)
    doc.addEventListener('selectionchange', () => {
      if (!this.pressing) this.scheduleSelection(300)
    })
    doc.addEventListener('pointermove', (event) => {
      const point = this.toClient(new DOMRect(event.clientX, event.clientY, 0, 0))
      this.handlers.onPointerMove(point.left, point.top)
    })
    doc.addEventListener('keydown', (event) => this.handlers.onKey(event))
    doc.addEventListener('click', (event) => this.handleClick(event))
    doc.addEventListener('auxclick', (event) => event.preventDefault())
    doc.addEventListener('submit', (event) => event.preventDefault())
    doc.addEventListener('dragstart', (event) => event.preventDefault())
    doc.addEventListener('scroll', () => this.window.scrollTo(0, 0))
  }

  private handleClick(event: MouseEvent) {
    const target = event.target as Element
    const link = target.closest('a')
    const href = link?.getAttribute('href') ?? link?.getAttribute('xlink:href')
    if (link && href) {
      event.preventDefault()
      this.handlers.onLink(this.section, href, link, this.toClient(link.getBoundingClientRect()))
      return
    }
    if (!this.window.getSelection()?.isCollapsed) return

    const noteId = target.closest<HTMLElement>('.reader-note')?.dataset.id
    const highlight = noteId
      ? this.highlights.find((item) => item.id === noteId)
      : this.hitHighlight(event.clientX, event.clientY)
    if (highlight) {
      this.handlers.onHighlight(highlight, this.rectOfHighlight(highlight))
      return
    }

    if (target.localName === 'img') {
      const image = target as HTMLImageElement
      if (image.naturalWidth > 120 && image.naturalHeight > 120) {
        this.handlers.onImage(image.src, image.alt)
        return
      }
    }
    const point = this.toClient(new DOMRect(event.clientX, event.clientY, 0, 0))
    this.handlers.onTap(point.left, point.top, (event as PointerEvent).pointerType === 'touch')
  }
}

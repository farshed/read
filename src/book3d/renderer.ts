import { DARK_MARKS, LIGHT_MARKS } from '../engine/css'
import { PageTurnInput } from '../engine/input'
import { Renderer, prefersReducedMotion, type RendererContext } from '../engine/renderer'
import { anchorOffset, type ReaderStyle, type Target } from '../engine/types'
import type { Highlight } from '../types'
import { loadDesk } from './desks'
import { LeafStore, leafKey, sameLeaf, type Leaf, type PagePoint } from './leaves'
import { playPageSound, preparePageSound } from './sound'
import type { BookScene, PageHit, PagePair } from './scene'

const COUNT_DELAY = 900
const TEXT_REACH = 3
const EDGE = 0.86
const DRAG_START = 6
const TINTS = ['#26374f', '#5a2430', '#2c4a3a', '#4b3a5c', '#5b4327', '#30454b']
const NOTE_COLORS = { yellow: '#ffd60a', green: '#30d158', blue: '#409cff', pink: '#ff6482', purple: '#bf7af0', underline: '#ff3b30' }

type Spread = [Leaf | null, Leaf | null]

interface Prepared {
  spread: Spread
  pages: PagePair
}

interface Painted {
  leaf: Leaf
  base: HTMLCanvasElement
  canvas: HTMLCanvasElement
}

interface Press {
  x: number
  y: number
  time: number
  lastX: number
  lastTime: number
  speed: number
  hit: PageHit | null
  leaf: Leaf | null
  text: number | null
  mode: 'waiting' | 'turning' | 'selecting' | 'panning' | 'ignored'
}

interface Selected {
  section: number
  start: number
  end: number
}

export class Book3dRenderer extends Renderer {
  private readonly stage = document.createElement('div')
  private store: LeafStore | null = null
  private storePromise: Promise<LeafStore> | null = null
  private scenePromise: Promise<BookScene> | null = null
  private view: BookScene | null = null
  private current: Prepared | null = null
  private following: Prepared | null = null
  private preceding: Prepared | null = null
  private readonly painted = new Map<string, Promise<Painted>>()
  private readonly ready = new Map<string, Painted>()
  private anchor: Target | null = null
  private pending = false
  private token = 0
  private selection: Selected | null = null
  private press: Press | null = null
  private bookmarked = false
  private countTimer = 0
  private countRun = 0

  constructor(context: RendererContext, style: ReaderStyle) {
    super(context, style)
    this.stage.className = 'book-stage'
    context.host.append(this.stage)
  }

  private get rtl() {
    return this.context.book.info.rtl
  }

  private get paperColor() {
    return this.context.book.info.fixedLayout ? '#ffffff' : this.style.colors.background
  }

  private openStore(): Promise<LeafStore> {
    this.storePromise ??= LeafStore.create(this.context.book, this.style, (section) => this.createFrame(section, this.stage)).then(
      (store) => {
        if (this.alive) this.store = store
        else store.close()
        return store
      },
    )
    return this.storePromise
  }

  private openScene(store: LeafStore): Promise<BookScene> {
    this.scenePromise ??= import('./scene').then(({ BookScene }) => {
      const { info } = this.context.book
      const characters = this.context.lengths.reduce((sum, length) => sum + length, 0)
      const bulk = Math.min(1, info.fixedLayout ? info.spine.length / 400 : characters / 600_000)
      const tint = TINTS[Array.from(info.title).reduce((sum, letter) => sum + letter.codePointAt(0)!, 0) % TINTS.length]
      const view = new BookScene(this.context.host, store.size.width / store.size.height, bulk, tint)
      if (!this.alive) {
        view.dispose()
        return view
      }
      this.view = view
      view.setLook(this.style.book3d)
      view.setPaperColor(this.paperColor)
      view.setBookmarked(this.bookmarked)
      this.listen(view)
      void this.loadCover(view)
      return view
    })
    return this.scenePromise
  }

  private async loadCover(view: BookScene) {
    try {
      const blob = await this.context.book.coverBlob()
      if (!blob) return
      const bitmap = await createImageBitmap(blob)
      const canvas = document.createElement('canvas')
      const scale = Math.min(1, 900 / bitmap.width)
      canvas.width = Math.round(bitmap.width * scale)
      canvas.height = Math.round(bitmap.height * scale)
      canvas.getContext('2d')!.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
      bitmap.close()
      if (this.alive) view.setCover(canvas)
    } catch {
      return
    }
  }

  private physical<T>([first, second]: [T, T]): { left: T; right: T } {
    return this.rtl ? { left: second, right: first } : { left: first, right: second }
  }

  private leafOn(side: 'left' | 'right'): Leaf | null {
    return this.current ? this.physical(this.current.spread)[side] : null
  }

  private async prepare(store: LeafStore, spread: Spread): Promise<Prepared> {
    const [first, second] = await Promise.all(spread.map((leaf) => (leaf ? this.paintLeaf(store, leaf) : null)))
    const { left, right } = this.physical([first?.canvas ?? null, second?.canvas ?? null])
    const read = this.progressOf(store, spread[0] ?? spread[1]!)
    return { spread, pages: { left, right, progress: this.rtl ? 1 - read : read } }
  }

  private progressOf(store: LeafStore, { section, page }: Leaf) {
    const { lengths } = this.context
    const total = lengths.reduce((sum, length) => sum + length, 0) || 1
    const before = lengths.slice(0, section).reduce((sum, length) => sum + length, 0)
    return (before + (lengths[section] * page) / (store.counts[section] ?? 1)) / total
  }

  private paintLeaf(store: LeafStore, leaf: Leaf): Promise<Painted> {
    const key = leafKey(leaf)
    let painted = this.painted.get(key)
    if (!painted) {
      painted = store.paint(leaf).then((base) => {
        const canvas = document.createElement('canvas')
        canvas.width = base.width
        canvas.height = base.height
        const result = { leaf, base, canvas }
        this.compose(store, result)
        if (this.painted.get(key) === painted) this.ready.set(key, result)
        return result
      })
      this.painted.set(key, painted)
      painted.catch(() => this.painted.delete(key))
    }
    return painted
  }

  private compose(store: LeafStore, { leaf, base, canvas }: Painted) {
    const context = canvas.getContext('2d')!
    const { info } = this.context.book
    const dark = this.style.colors.dark && !info.fixedLayout
    context.setTransform(1, 0, 0, 1, 0, 0)
    context.globalCompositeOperation = 'source-over'
    context.drawImage(base, 0, 0)
    context.scale(canvas.width / store.size.width, canvas.height / store.size.height)
    context.globalCompositeOperation = dark ? 'source-over' : 'multiply'

    const fill = (span: { start: number; end: number }, color: string) => {
      context.fillStyle = color
      for (const rect of store.rects(leaf, span)) context.fillRect(rect.left, rect.top, rect.width, rect.height)
    }
    const marks = dark ? DARK_MARKS : LIGHT_MARKS
    for (const highlight of this.highlights) {
      if (highlight.section !== leaf.section) continue
      if (highlight.color === 'underline') {
        context.fillStyle = '#ff3b30'
        for (const rect of store.rects(leaf, highlight)) context.fillRect(rect.left, rect.bottom - 1, rect.width, 2)
      } else {
        fill(highlight, marks[highlight.color])
      }
    }
    const search = this.marks.get('search')
    if (search?.section === leaf.section) fill(search, '#ff950099')
    const speech = this.marks.get('speech')
    if (speech?.section === leaf.section) fill(speech, '#0a84ff44')
    if (this.selection?.section === leaf.section) fill(this.selection, '#4a9dff66')

    context.globalCompositeOperation = 'source-over'
    for (const highlight of this.highlights) {
      const rect = highlight.note && highlight.section === leaf.section ? store.rects(leaf, highlight)[0] : undefined
      if (!rect) continue
      context.fillStyle = NOTE_COLORS[highlight.color]
      context.fillRect(Math.max(4, rect.left - 20), rect.top + rect.height / 2 - 6, 12, 12)
    }
    if (!info.fixedLayout && store.margins.bottom >= 20) {
      const counts = this.pageCounts()
      const number = counts.slice(0, leaf.section).reduce((sum, count) => sum + count, 0) + leaf.page + 1
      context.fillStyle = this.style.colors.text
      context.globalAlpha = 0.55
      context.font = '13px Georgia, serif'
      context.textAlign = 'center'
      const inset = Math.min(26, store.margins.bottom / 2 - 5)
      context.fillText(String(number), store.size.width / 2, store.size.height - inset)
      context.globalAlpha = 1
    }
  }

  private repaint(section?: number) {
    if (!this.store) return
    for (const painted of this.ready.values()) {
      if (section !== undefined && (painted.leaf.section !== section || !this.isVisible(painted.leaf))) continue
      this.compose(this.store, painted)
      this.view?.refresh(painted.canvas)
    }
  }

  private isVisible(leaf: Leaf) {
    return this.current?.spread.some((shown) => sameLeaf(shown, leaf)) ?? false
  }

  async goTo(target: Target) {
    const token = ++this.token
    this.pending = true
    this.anchor = target
    this.view?.finishTurn()
    if (!this.view) loadDesk(this.style.book3d.desk).catch(() => undefined)
    if (!this.view && this.style.book3d.sound) preparePageSound()
    const busyTimer = this.startBusyTimer()
    try {
      const store = await this.openStore()
      const leaf = await store.find(target)
      if (token !== this.token || !this.alive) return
      const visible = this.isVisible(leaf)
      const prepared = visible ? this.current! : await this.prepare(store, await store.spreadAt(leaf))
      const view = await this.openScene(store)
      if (token !== this.token || !this.alive) return
      const { current } = this
      if (!current) {
        view.show(prepared.pages)
        if (!prefersReducedMotion() && !this.location) view.playOpening()
      } else if (!visible) {
        const from = current.spread[0] ?? current.spread[1]!
        const forward = leaf.section > from.section || (leaf.section === from.section && leaf.page > from.page)
        this.animate(view, forward, prepared)
      }
      view.setFocus(sameLeaf(this.physical(prepared.spread).left, leaf) ? 'left' : 'right')
      this.commit(prepared)
      if ('offset' in target) this.anchor = target
    } finally {
      window.clearTimeout(busyTimer)
      if (token === this.token) {
        this.pending = false
        this.context.handlers.onBusy(false)
      }
    }
  }

  private animate(view: BookScene, forward: boolean, prepared: Prepared) {
    if (this.style.book3d.sound) void playPageSound()
    if (prefersReducedMotion()) view.show(prepared.pages)
    else view.startTurn(forward !== this.rtl, prepared.pages, { onEnd: () => undefined })
  }

  private commit(prepared: Prepared) {
    this.current = prepared
    this.following = null
    this.preceding = null
    this.report()
    window.setTimeout(() => void this.prepareNeighbours().catch(() => undefined), 40)
  }

  private report() {
    const { store, current, view } = this
    if (!store || !current) return
    const shown = current.spread.filter((leaf) => leaf !== null)
    const focused = view?.single ? this.leafOn(view.focus) : null
    const visible = focused ? [focused] : shown
    const [first] = visible
    const last = visible[visible.length - 1]
    const range = store.range(first)
    const { sectionCount } = this.context.book
    this.location = {
      section: first.section,
      start: range.start,
      end: last !== first && last.section === first.section ? store.range(last).end : range.end,
      page: first.page,
      pagesOnScreen: visible.length,
      atBookStart: first.section === 0 && first.page === 0,
      atBookEnd: last.section === sectionCount - 1 && last.page === (store.counts[last.section] ?? 1) - 1,
    }
    this.anchor = { section: first.section, offset: anchorOffset(this.location) }
    this.context.handlers.onLocation(this.location)
    this.context.handlers.onPageCounts(this.pageCounts())
    window.clearTimeout(this.countTimer)
    if (this.context.book.info.fixedLayout) return
    this.countTimer = window.setTimeout(() => void this.countPages().catch(() => undefined), COUNT_DELAY)
  }

  private async neighbour(store: LeafStore, { spread }: Prepared, forward: boolean): Promise<Prepared | null> {
    if (forward) {
      const first = spread[1] && (await store.after(spread[1]))
      return first ? this.prepare(store, [first, await store.after(first)]) : null
    }
    const second = spread[0] && (await store.before(spread[0]))
    return second ? this.prepare(store, [await store.before(second), second]) : null
  }

  private async prepareNeighbours() {
    const { store, current } = this
    if (!store || !current || this.pending || !this.alive) return
    const isStale = () => current !== this.current || store !== this.store || !this.alive
    const following = await this.neighbour(store, current, true)
    if (isStale()) return
    this.following = following
    const preceding = await this.neighbour(store, current, false)
    if (isStale()) return
    this.preceding = preceding
    this.tidy(store)
  }

  private tidy(store: LeafStore) {
    if (this.view?.turning) {
      const { current } = this
      window.setTimeout(() => {
        if (this.alive && current === this.current && store === this.store) this.tidy(store)
      }, 400)
      return
    }
    const leaves = [this.current, this.following, this.preceding].flatMap((item) => item?.spread ?? []).filter((leaf) => leaf !== null)
    const kept = new Set(leaves.map(leafKey))
    for (const [key, { canvas }] of this.ready) {
      if (kept.has(key)) continue
      this.view?.release(canvas)
      this.ready.delete(key)
      this.painted.delete(key)
    }
    store.keepNear(leaves.map((leaf) => leaf.section))
  }

  private async turnPage(forward: boolean) {
    const { store, view } = this
    if (!store || !view || this.pending) return
    view.finishTurn()
    const { current } = this
    if (!current) return
    if (view.single) {
      const [first, second] = current.spread
      const focused = this.leafOn(view.focus)
      const other = forward ? second : first
      if (other && !sameLeaf(focused, other)) {
        view.setFocus(view.focus === 'left' ? 'right' : 'left')
        this.report()
        return
      }
    }
    const token = ++this.token
    this.pending = true
    try {
      const prepared = (forward ? this.following : this.preceding) ?? (await this.neighbour(store, current, forward))
      if (token !== this.token || !this.alive || !prepared) return
      this.animate(view, forward, prepared)
      view.setFocus(forward !== this.rtl ? 'left' : 'right')
      this.dropSelection()
      this.commit(prepared)
    } finally {
      if (token === this.token) this.pending = false
    }
  }

  next() {
    return this.turnPage(true)
  }

  previous() {
    return this.turnPage(false)
  }

  async restyle(style: ReaderStyle) {
    const pageStyle = (value: ReaderStyle) => JSON.stringify({ ...value, book3d: null, transition: null, columns: null })
    const samePages = pageStyle(style) === pageStyle(this.style)
    this.style = style
    this.view?.setLook(style.book3d)
    this.view?.setPaperColor(this.paperColor)
    if (samePages || !this.storePromise) return
    const { store, anchor } = this
    this.token++
    this.countRun++
    this.view?.finishTurn()
    this.store = null
    this.storePromise = null
    this.current = null
    this.following = null
    this.preceding = null
    this.selection = null
    for (const { canvas } of this.ready.values()) this.view?.release(canvas)
    this.ready.clear()
    this.painted.clear()
    store?.close()
    if (anchor) await this.goTo(anchor)
  }

  async resize() {
    const { view } = this
    if (!view) return
    const { single } = view
    view.resize()
    if (view.single === single) return
    if (view.single && !this.leafOn(view.focus)) view.setFocus(view.focus === 'left' ? 'right' : 'left')
    this.report()
  }

  zoom = (step: -1 | 0 | 1) => {
    if (step) this.view?.zoomBy(step > 0 ? 1.25 : 0.8)
    else this.view?.zoomTo(1)
    return true
  }

  setBookmarked = (bookmarked: boolean) => {
    this.bookmarked = bookmarked
    this.view?.setBookmarked(bookmarked)
  }

  pageCounts() {
    if (this.context.book.info.fixedLayout) return this.context.lengths.map(() => 1)
    return this.estimateCounts(this.store?.counts ?? [], 1)
  }

  pageInSection(section: number, offset: number) {
    return this.store?.pageOfOffset(section, offset) ?? super.pageInSection(section, offset)
  }

  private async countPages() {
    const { store } = this
    if (!store) return
    const run = ++this.countRun
    let changed = false
    for (let section = 0; section < this.context.book.sectionCount; section++) {
      const counted = await store.count(section)
      if (run !== this.countRun || !this.alive) return
      if (!counted) continue
      changed = true
      this.context.handlers.onPageCounts(this.pageCounts())
    }
    if (changed) this.repaint()
  }

  setHighlights(highlights: Highlight[]) {
    super.setHighlights(highlights)
    this.repaint()
  }

  setMark(...[name, mark]: Parameters<Renderer['setMark']>) {
    super.setMark(name, mark)
    this.repaint()
  }

  private dropSelection() {
    if (!this.selection) return
    const { section } = this.selection
    this.selection = null
    this.repaint(section)
    this.context.handlers.onSelection(null)
  }

  clearSelection() {
    this.dropSelection()
  }

  protected loadedFrames() {
    return []
  }

  protected placeNotes() {}

  private listen(view: BookScene) {
    const { canvas } = view
    const wheel = new PageTurnInput(
      this.rtl,
      (direction) => void this.turnPage(direction > 0),
      () => !view.zoomed,
    )
    wheel.attachWheel(canvas)
    canvas.addEventListener(
      'wheel',
      (event) => {
        if (!event.ctrlKey && !view.zoomed) return
        event.preventDefault()
        if (event.ctrlKey) view.zoomBy(Math.exp(-event.deltaY * 0.01), { x: event.clientX, y: event.clientY })
        else view.panByPixels(event.deltaX, event.deltaY)
      },
      { passive: false },
    )
    canvas.addEventListener('pointerdown', (event) => this.onPointerDown(view, event))
    canvas.addEventListener('pointermove', (event) => this.onPointerMove(view, event))
    canvas.addEventListener('pointerup', (event) => this.onPointerUp(view, event))
    canvas.addEventListener('pointercancel', () => {
      view.releaseTurn(0)
      this.press = null
    })
    canvas.addEventListener('dblclick', (event) => this.selectWord(view, event))
  }

  private locate(view: BookScene, clientX: number, clientY: number) {
    const hit = view.pick(clientX, clientY)
    const leaf = hit && this.leafOn(hit.side)
    const size = this.store?.size
    const point: PagePoint | null = hit && size ? { x: hit.u * size.width, y: hit.v * size.height } : null
    return { hit, leaf, point }
  }

  private onPointerDown(view: BookScene, event: PointerEvent) {
    if (event.button !== 0 || !event.isPrimary) return
    view.canvas.setPointerCapture(event.pointerId)
    if (view.turning) view.finishTurn()
    const { hit, leaf, point } = this.locate(view, event.clientX, event.clientY)
    const found = leaf && point && event.pointerType === 'mouse' ? this.store?.textAt(leaf, point) : null
    this.press = {
      x: event.clientX,
      y: event.clientY,
      time: event.timeStamp,
      lastX: event.clientX,
      lastTime: event.timeStamp,
      speed: 0,
      hit,
      leaf,
      text: found && found.distance <= TEXT_REACH ? found.offset : null,
      mode: 'waiting',
    }
    this.dropSelection()
  }

  private onPointerMove(view: BookScene, event: PointerEvent) {
    this.context.handlers.onPointerMove(event.clientX, event.clientY)
    const { press } = this
    if (!press) {
      this.updateCursor(view, event)
      return
    }
    if (press.mode === 'waiting') {
      if (Math.hypot(event.clientX - press.x, event.clientY - press.y) < DRAG_START) return
      press.mode = this.startDrag(view, press)
    }
    if (press.mode === 'turning') {
      const time = Math.max(1, event.timeStamp - press.lastTime)
      press.speed = press.speed * 0.6 + ((event.clientX - press.lastX) / time) * 0.4
      view.dragTurn(event.clientX, event.clientY)
    } else if (press.mode === 'panning') {
      view.panByPixels(press.lastX - event.clientX, press.y - event.clientY)
      press.y = event.clientY
    } else if (press.mode === 'selecting') {
      this.extendSelection(view, press, event)
    }
    press.lastX = event.clientX
    press.lastTime = event.timeStamp
  }

  private updateCursor(view: BookScene, event: PointerEvent) {
    if (event.pointerType !== 'mouse') return
    const { hit, leaf, point } = this.locate(view, event.clientX, event.clientY)
    let cursor = 'default'
    if (hit && leaf && point && this.store) {
      const near = this.store.textAt(leaf, point)
      if (this.store.linkAt(leaf, point)) cursor = 'pointer'
      else if (near && near.distance <= TEXT_REACH) cursor = 'text'
      else cursor = 'grab'
    }
    view.canvas.style.cursor = cursor
  }

  private startDrag(view: BookScene, press: Press): Press['mode'] {
    if (press.text !== null) return 'selecting'
    if (view.zoomed) return 'panning'
    if (!press.hit || this.pending) return 'ignored'
    const toLeft = press.hit.side === 'right'
    const forward = toLeft !== this.rtl
    const prepared = forward ? this.following : this.preceding
    if (!prepared) return 'ignored'
    view.startTurn(toLeft, prepared.pages, {
      drag: { grip: 1 - press.hit.v * 2 },
      onEnd: (completed) => {
        if (!completed || !this.alive) return
        view.setFocus(forward !== this.rtl ? 'left' : 'right')
        this.commit(prepared)
      },
    })
    if (this.style.book3d.sound) void playPageSound()
    return 'turning'
  }

  private extendSelection(view: BookScene, press: Press, event: PointerEvent) {
    const { leaf, point } = this.locate(view, event.clientX, event.clientY)
    if (!leaf || !point || press.text === null || leaf.section !== press.leaf?.section) return
    const found = this.store?.textAt(leaf, point)
    if (!found) return
    const start = Math.min(press.text, found.offset)
    const end = Math.max(press.text, found.offset) + 1
    if (this.selection?.start === start && this.selection.end === end) return
    this.selection = { section: leaf.section, start, end }
    this.repaint(leaf.section)
  }

  private onPointerUp(view: BookScene, event: PointerEvent) {
    const { press } = this
    this.press = null
    if (!press) return
    if (press.mode === 'turning') view.releaseTurn(press.speed)
    else if (press.mode === 'selecting') this.reportSelection(view)
    else if (press.mode === 'waiting') this.click(view, press, event)
  }

  private click(view: BookScene, press: Press, event: PointerEvent) {
    const { handlers } = this.context
    const { store } = this
    const { leaf, hit } = press
    if (!leaf || !hit || !store) {
      handlers.onTap(event.clientX, event.clientY, event.pointerType === 'touch')
      return
    }
    const point = { x: hit.u * store.size.width, y: hit.v * store.size.height }
    const link = store.linkAt(leaf, point)
    const href = link?.anchor.getAttribute('href') ?? link?.anchor.getAttribute('xlink:href')
    if (link && href) {
      handlers.onLink(leaf.section, href, link.anchor, this.clientRect(view, hit.side, [link.rect]))
      return
    }
    const touched = this.highlights.find(
      (highlight) =>
        highlight.section === leaf.section &&
        store.rects(leaf, highlight).some((rect, index) => {
          const reach = highlight.note && index === 0 ? 22 : 0
          return point.x >= rect.left - reach && point.x <= rect.right && point.y >= rect.top && point.y <= rect.bottom
        }),
    )
    if (touched) {
      handlers.onHighlight(touched, this.clientRect(view, hit.side, store.rects(leaf, touched)))
      return
    }
    const outward = hit.side === 'right' ? hit.u : 1 - hit.u
    if (outward > EDGE) void this.turnPage((hit.side === 'right') !== this.rtl)
    else handlers.onTap(event.clientX, event.clientY, event.pointerType === 'touch')
  }

  private selectWord(view: BookScene, event: MouseEvent) {
    const { store } = this
    const { leaf, point } = this.locate(view, event.clientX, event.clientY)
    const found = store && leaf && point ? store.textAt(leaf, point) : null
    if (!store || !leaf || !found || found.distance > TEXT_REACH) return
    const text = store.textOf(leaf.section)
    const isWord = (index: number) => /[\p{L}\p{N}\p{M}'’-]/u.test(text[index] ?? '')
    let start = found.offset
    let end = found.offset + 1
    while (start > 0 && isWord(start - 1)) start--
    while (end < text.length && isWord(end)) end++
    this.selection = { section: leaf.section, start, end }
    this.repaint(leaf.section)
    this.reportSelection(view)
  }

  private reportSelection(view: BookScene) {
    const { selection, store } = this
    if (!selection || !store) return
    const raw = store.textOf(selection.section).slice(selection.start, selection.end)
    const start = selection.start + raw.length - raw.trimStart().length
    const end = selection.end - (raw.length - raw.trimEnd().length)
    if (end <= start) {
      this.dropSelection()
      return
    }
    const boxes = (['left', 'right'] as const).flatMap((side) => {
      const leaf = this.leafOn(side)
      const rects = leaf?.section === selection.section ? store.rects(leaf, { start, end }) : []
      return rects.length ? [this.clientRect(view, side, rects)] : []
    })
    if (!boxes.length) return
    this.context.handlers.onSelection({
      section: selection.section,
      start,
      end,
      text: raw.replace(/\s+/g, ' ').trim(),
      rect: boxes[0],
    })
  }

  private clientRect(view: BookScene, side: 'left' | 'right', rects: DOMRect[]): DOMRect {
    const { width, height } = this.store!.size
    const points = rects.flatMap((rect) =>
      [rect.left, rect.right].flatMap((x) =>
        [rect.top, rect.bottom].map((y) => view.project({ side, u: x / width, v: y / height })),
      ),
    )
    const left = Math.min(...points.map((point) => point.x))
    const top = Math.min(...points.map((point) => point.y))
    return new DOMRect(
      left,
      top,
      Math.max(...points.map((point) => point.x)) - left,
      Math.max(...points.map((point) => point.y)) - top,
    )
  }

  destroy() {
    window.clearTimeout(this.countTimer)
    this.countRun++
    this.store?.close()
    this.view?.dispose()
    super.destroy()
  }
}

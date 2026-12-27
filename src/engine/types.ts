import type { Book3dLook } from '../book3d/looks'
import type { Highlight, HighlightColor } from '../types'

export interface PageColors {
  background: string
  text: string
  link: string
  dark: boolean
  keepPublisherColors: boolean
}

export type PageTransition = 'slide' | 'fade' | 'none'

export type ReadingLayout = 'paged' | 'scroll' | 'book'

export interface ReaderStyle {
  layout: ReadingLayout
  book3d: Book3dLook
  columns: 'auto' | 'one' | 'two'
  transition: PageTransition
  fontScale: number
  fontFamily: string | null
  weight: number
  thicken: boolean
  lineHeight: number | null
  letterSpacing: number
  wordSpacing: number
  margin: number
  verticalMargin: number | null
  justify: boolean | null
  colors: PageColors
}

export type Target = { section: number } & (
  | { offset: number }
  | { fragment: string }
  | { fraction: number }
  | { page: number }
  | { atEnd: true }
)

export interface ReadingLocation {
  section: number
  start: number
  end: number
  page: number
  pagesOnScreen: number
  atBookStart: boolean
  atBookEnd: boolean
}

export function anchorOffset({ start, end }: ReadingLocation): number {
  return start < end ? start : Math.max(0, start - 1)
}

export interface SelectionInfo {
  section: number
  start: number
  end: number
  text: string
  rect: DOMRect
}

export type MarkName = 'search' | 'speech'

export interface FrameHandlers {
  onLink(section: number, href: string, anchor: Element, rect: DOMRect): void
  onImage(src: string, alt: string): void
  onHighlight(highlight: Highlight, rect: DOMRect): void
  onTap(clientX: number, clientY: number, touch: boolean): void
  onSelection(selection: SelectionInfo | null): void
  onKey(event: KeyboardEvent): void
  onPointerDown(): void
  onPointerMove(clientX: number, clientY: number): void
}

export interface EngineHandlers extends FrameHandlers {
  onLocation(location: ReadingLocation): void
  onPageCounts(counts: number[]): void
  onBusy(busy: boolean): void
  onError(error: unknown): void
}

export const HIGHLIGHT_COLORS: HighlightColor[] = ['yellow', 'green', 'blue', 'pink', 'purple', 'underline']

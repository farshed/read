import {
  ALargeSmall, Bookmark, Box, ChevronLeft, ChevronRight, FileDown, Headphones, Library, LoaderCircle, Maximize, NotebookPen, Search, TableOfContents,
} from 'lucide-react'
import { useCallback, useEffect, useEffectEvent, useRef, useState } from 'react'
import { toast } from 'sonner'
import { DESKS } from '../book3d/looks'
import { Unsupported3dError } from '../book3d/raster'
import { ReaderEngine } from '../engine/engine'
import { anchorOffset, type ReadingLocation, type SelectionInfo, type Target } from '../engine/types'
import { EpubBook } from '../epub/book'
import type { BookSource, LinkTarget, SearchResult } from '../books/source'
import { hrefOf } from '../route'
import { useLibrary } from '../store/library'
import { DEFAULT_FONT_STEP, readerStyle, useSettings } from '../store/settings'
import type { Book, BookLocation, Highlight, HighlightColor } from '../types'
import { useMediaQuery } from '../ui/hooks'
import { AppearancePanel } from './AppearancePanel'
import { ContentsPanel, type ContentsTab } from './ContentsPanel'
import { FloatingCard } from './FloatingCard'
import { Footer } from './Footer'
import { ImageViewer } from './ImageViewer'
import { LookUpCard } from './LookUpCard'
import { MarkCard } from './MarkCard'
import { PdfPreview } from './PdfPreview'
import { SearchPanel } from './SearchPanel'
import { SpeechBar } from './SpeechBar'
import { SpeechPlayer, type SpeechStatus } from './speech'
import { useAnnotations } from './useAnnotations'
import { chapterIndexAt, useContents } from './useContents'
import { noteReadingActivity, useReadingTimer } from './useReadingTimer'

type Panel = 'contents' | 'search' | 'appearance' | null

type Floating =
  | { kind: 'selection'; selection: SelectionInfo }
  | { kind: 'highlight'; id: string; rect: DOMRect; editing: boolean }
  | { kind: 'lookup'; text: string; rect: DOMRect }
  | { kind: 'note'; text: string; target: LinkTarget; rect: DOMRect }
  | null

const NOTE_MARK = /^[[(]?(\d{1,4}|[*†‡§]+|[a-z])[\])]?\.?$/i
const SHORT_NOTE = 800
const canSpeak = 'speechSynthesis' in window

function progressAt(lengths: number[], location: ReadingLocation) {
  if (location.atBookEnd) return 1
  const total = lengths.reduce((sum, length) => sum + length, 0)
  const before = lengths.slice(0, location.section).reduce((sum, length) => sum + length, 0)
  return total ? Math.min(0.99, (before + location.start) / total) : location.section / lengths.length
}

function createHighlight(bookId: string, selection: SelectionInfo, color: HighlightColor): Highlight {
  const { section, start, end, text } = selection
  return {
    id: crypto.randomUUID(),
    bookId,
    kind: 'highlight',
    section,
    start,
    end,
    text,
    color,
    note: '',
    createdAt: Date.now(),
  }
}

export function Reader({ book, source }: { book: Book; source: BookSource }) {
  const { info } = source
  const settings = useSettings()
  const systemDark = useMediaQuery('(prefers-color-scheme: dark)')
  const dark = settings.appearance === 'dark' || (settings.appearance === 'system' && systemDark)
  const style = readerStyle(settings, dark)
  const styleKey = JSON.stringify(style)
  const in3d = settings.layout === 'book'
  const turnsPages = info.fixedLayout || settings.layout !== 'scroll'

  const hostRef = useRef<HTMLDivElement>(null)
  const [engine, setEngine] = useState<ReaderEngine | null>(null)
  const [player, setPlayer] = useState<SpeechPlayer | null>(null)
  const [location, setLocation] = useState<ReadingLocation | null>(null)
  const [counts, setCounts] = useState<number[]>([])
  const [busy, setBusy] = useState(true)
  const [panel, setPanel] = useState<Panel>(null)
  const [tab, setTab] = useState<ContentsTab>('contents')
  const [floating, setFloating] = useState<Floating>(null)
  const [image, setImage] = useState<{ src: string; alt: string } | null>(null)
  const [previewOpen, setPreviewOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [history, setHistory] = useState<BookLocation[]>([])
  const [speech, setSpeech] = useState<SpeechStatus>('stopped')
  const [nearEdge, setNearEdge] = useState(true)
  const [pinned, setPinned] = useState(false)

  const { highlights, bookmarks, save, remove } = useAnnotations(book.id)
  const chapters = useContents(source)
  useReadingTimer()

  const goTo = useCallback(
    (target: Target) => {
      void engine?.goTo(target)
    },
    [engine],
  )

  const jump = (target: Target) => {
    if (location) setHistory((items) => [...items.slice(-19), { section: location.section, offset: anchorOffset(location) }])
    goTo(target)
  }

  const goBack = () => {
    const last = history.at(-1)
    if (!last) return
    setHistory(history.slice(0, -1))
    goTo(last)
  }

  const visibleBookmarks = location
    ? bookmarks.filter(
        ({ section, start }) =>
          section === location.section && (start === location.start || (start > location.start && start < location.end)),
      )
    : []

  const toggleBookmark = async () => {
    if (!location) return
    if (visibleBookmarks.length) {
      for (const bookmark of visibleBookmarks) remove(bookmark.id)
      return
    }
    const { text } = await source.sectionText(location.section)
    save({
      id: crypto.randomUUID(),
      bookId: book.id,
      kind: 'bookmark',
      section: location.section,
      start: location.start,
      text: text.slice(location.start, Math.min(location.end, location.start + 160)).replace(/\s+/g, ' ').trim(),
      createdAt: Date.now(),
    })
  }

  const addHighlight = (selection: SelectionInfo, color: HighlightColor): Highlight => {
    for (const item of highlights) {
      const covered = item.section === selection.section && item.start >= selection.start && item.end <= selection.end
      if (covered && !item.note) remove(item.id)
    }
    const highlight = createHighlight(book.id, selection, color)
    save(highlight)
    settings.update({ highlightColor: color })
    engine?.clearSelection()
    return highlight
  }

  const togglePanel = (next: Panel) => {
    setFloating(null)
    setPanel(panel === next ? null : next)
    if (next !== 'search') engine?.setMark('search', null)
  }

  const closeOverlays = () => {
    setPanel(null)
    setFloating(null)
    engine?.setMark('search', null)
  }

  const openLink = async (section: number, href: string, anchor: Element, rect: DOMRect) => {
    const target = source.resolveLink(section, href)
    if (!target) {
      if (/^(https?|mailto):/i.test(href)) window.open(href, '_blank', 'noopener,noreferrer')
      return
    }
    const type = `${anchor.getAttribute('epub:type') ?? ''} ${anchor.getAttribute('role') ?? ''}`
    const declared = /noteref/.test(type)
    if (target.fragment && !/backlink/.test(type) && (declared || NOTE_MARK.test(anchor.textContent?.trim() ?? ''))) {
      const { ids } = await source.sectionText(target.section)
      const isLater = target.section > section || (ids.get(target.fragment) ?? 0) > (location?.start ?? 0)
      const text = declared || isLater ? await source.noteText(target) : null
      if (text && (declared || text.length <= SHORT_NOTE)) {
        setFloating({ kind: 'note', text, target, rect })
        return
      }
    }
    jump(target.fragment ? target : { section: target.section, offset: 0 })
  }

  const zoom = (step: -1 | 0 | 1) => {
    if (engine?.zoom(step)) return
    if (step) settings.stepFont(step)
    else settings.update({ fontStep: DEFAULT_FONT_STEP })
  }

  const handleKey = (event: KeyboardEvent) => {
    if (previewOpen) return
    noteReadingActivity()
    const target = event.target as HTMLElement
    const typing = /^(input|textarea|select)$/.test(target.localName ?? '')
    const { key } = event
    if (key === 'Escape') {
      if (image) setImage(null)
      else if (floating || panel) closeOverlays()
      return
    }
    if (event.metaKey || event.ctrlKey) {
      const actions: Record<string, () => void> = {
        f: () => {
          setFloating(null)
          setPanel('search')
        },
        d: () => void toggleBookmark(),
        '=': () => zoom(1),
        '+': () => zoom(1),
        '-': () => zoom(-1),
        '0': () => zoom(0),
      }
      const action = actions[key.toLowerCase()]
      if (!action) return
      event.preventDefault()
      action()
      return
    }
    if (typing || event.altKey || image) return
    if (key === ' ' && target.localName === 'button') return
    const forward = info.rtl ? 'ArrowLeft' : 'ArrowRight'
    const backward = info.rtl ? 'ArrowRight' : 'ArrowLeft'
    let handled = true
    if (key === forward || key === 'PageDown' || (key === ' ' && !event.shiftKey)) void engine?.next()
    else if (key === backward || key === 'PageUp' || key === ' ') void engine?.previous()
    else if (key === 'ArrowDown') {
      if (!engine?.scrollLines(1)) void engine?.next()
    } else if (key === 'ArrowUp') {
      if (!engine?.scrollLines(-1)) void engine?.previous()
    } else if (key === 'Home') jump({ section: 0, offset: 0 })
    else if (key === 'End') jump({ section: source.sectionCount - 1, atEnd: true })
    else handled = false
    if (handled) event.preventDefault()
  }

  const onKey = useEffectEvent(handleKey)
  const onLink = useEffectEvent((section: number, href: string, anchor: Element, rect: DOMRect) => {
    void openLink(section, href, anchor, rect)
  })
  const onPageTouched = useEffectEvent(() => {
    noteReadingActivity()
    closeOverlays()
  })
  const onTap = useEffectEvent((clientX: number, _clientY: number, touch: boolean) => {
    if (!touch) return
    const position = clientX / window.innerWidth
    if (position > 0.25 && position < 0.75) setPinned(!pinned)
    else if (turnsPages) void (position > 0.5 !== info.rtl ? engine?.next() : engine?.previous())
  })
  const onPointerMove = useEffectEvent((_clientX: number, clientY: number) => {
    noteReadingActivity()
    setNearEdge(clientY < 72 || clientY > window.innerHeight - 72)
  })
  const currentStyle = useEffectEvent(() => style)
  const startLocation = useEffectEvent(() => book.location ?? { section: 0, offset: 0 })
  const sectionLengths = useEffectEvent(() => book.sectionLengths)

  useEffect(() => {
    const created = new ReaderEngine(hostRef.current!, source, sectionLengths(), currentStyle(), {
      onLink: (section, href, anchor, rect) => onLink(section, href, anchor, rect),
      onImage: (src, alt) => setImage({ src, alt }),
      onHighlight: (highlight, rect) => setFloating({ kind: 'highlight', id: highlight.id, rect, editing: false }),
      onTap: (x, y, touch) => onTap(x, y, touch),
      onSelection: (selection) =>
        setFloating((current) =>
          selection ? { kind: 'selection', selection } : current?.kind === 'selection' ? null : current,
        ),
      onKey: (event) => onKey(event),
      onPointerDown: () => onPageTouched(),
      onPointerMove: (x, y) => onPointerMove(x, y),
      onLocation: (next) => {
        noteReadingActivity()
        setLocation(next)
        setFloating(null)
      },
      onPageCounts: setCounts,
      onBusy: setBusy,
      onError: (error) => {
        if (error instanceof Unsupported3dError) {
          useSettings.getState().update({ layout: 'paged' })
          toast.error(error.message)
        } else {
          toast.error('This page could not be opened.')
        }
      },
    })
    const speaker = new SpeechPlayer(
      created,
      () => {
        const { speechRate, speechVoice } = useSettings.getState()
        return { rate: speechRate, voice: speechVoice }
      },
      setSpeech,
    )
    setEngine(created)
    setPlayer(speaker)
    const start = startLocation()
    void created.goTo({ section: Math.min(start.section, source.sectionCount - 1), offset: start.offset })
    return () => {
      speaker.stop()
      created.destroy()
    }
  }, [source])

  useEffect(() => {
    if (engine) void engine.setStyle(JSON.parse(styleKey))
  }, [engine, styleKey])

  useEffect(() => engine?.setHighlights(highlights), [engine, highlights])

  const isBookmarked = visibleBookmarks.length > 0
  useEffect(() => engine?.setBookmarked(isBookmarked), [engine, isBookmarked])

  useEffect(() => {
    const listener = (event: KeyboardEvent) => onKey(event)
    window.addEventListener('keydown', listener)
    return () => window.removeEventListener('keydown', listener)
  }, [])

  useEffect(() => {
    document.title = book.title
  }, [book.title])

  const savePosition = useEffectEvent(() => {
    if (!location) return
    void useLibrary.getState().updateBook(book.id, {
      location: { section: location.section, offset: anchorOffset(location) },
      progress: progressAt(book.sectionLengths, location),
    })
  })

  useEffect(() => {
    if (!location) return
    const timer = window.setTimeout(() => savePosition(), 500)
    return () => window.clearTimeout(timer)
  }, [location])

  useEffect(() => {
    const flush = () => savePosition()
    window.addEventListener('pagehide', flush)
    return () => {
      window.removeEventListener('pagehide', flush)
      savePosition()
    }
  }, [])

  const pageOf = (section: number, offset: number) => engine?.pageNumber(section, offset) ?? 1
  const total = counts.reduce((sum, count) => sum + count, 0)
  const firstPage = location
    ? counts.slice(0, location.section).reduce((sum, count) => sum + count, 0) + location.page + 1
    : 1
  const chapterIndex = location ? chapterIndexAt(chapters, location.section, Math.max(location.start, location.end - 1)) : -1
  const chapter = chapters[chapterIndex]
  const nextChapter = chapters[chapterIndex + 1]
  const pagesLeft = location
    ? (nextChapter ? pageOf(nextChapter.section, nextChapter.offset) - 1 : total) - (firstPage + location.pagesOnScreen - 1)
    : null
  const last = history.at(-1)

  const targetOfPage = (page: number): { section: number; page: number } => {
    let rest = page - 1
    for (let section = 0; section < counts.length; section++) {
      if (rest < counts[section]) return { section, page: rest }
      rest -= counts[section]
    }
    return { section: source.sectionCount - 1, page: 0 }
  }
  const labelOfPage = (page: number) => {
    const target = targetOfPage(page)
    const offset = (target.page / (counts[target.section] || 1)) * (book.sectionLengths[target.section] ?? 0)
    return chapters[chapterIndexAt(chapters, target.section, offset)]?.label ?? book.title
  }

  const activeHighlight = floating?.kind === 'highlight' ? highlights.find((item) => item.id === floating.id) : undefined
  const chromeVisible = nearEdge || pinned || panel !== null || !location

  const renderMarkCard = () => {
    const selection = floating?.kind === 'selection' ? floating.selection : null
    const marked = selection ?? activeHighlight
    if (!marked || !floating || !('rect' in floating || selection)) return null
    const rect = selection ? selection.rect : (floating as { rect: DOMRect }).rect
    return (
      <MarkCard
        rect={rect}
        highlight={selection ? undefined : activeHighlight}
        editingNote={floating.kind === 'highlight' && floating.editing}
        onColor={(color) => {
          if (selection) addHighlight(selection, color)
          else if (activeHighlight) save({ ...activeHighlight, color })
          setFloating(null)
        }}
        onNote={() => {
          const highlight = selection ? addHighlight(selection, settings.highlightColor) : activeHighlight!
          setFloating({ kind: 'highlight', id: highlight.id, rect, editing: true })
        }}
        onNoteChange={(note) => {
          if (activeHighlight) save({ ...activeHighlight, note })
          setFloating((current) => (current?.kind === 'highlight' ? { ...current, editing: true } : current))
        }}
        onRemove={() => {
          if (activeHighlight) remove(activeHighlight.id)
          setFloating(null)
        }}
        onCopy={() => {
          void navigator.clipboard.writeText(marked.text).then(() => toast.success('Copied'))
          setFloating(null)
        }}
        onLookUp={() => setFloating({ kind: 'lookup', text: marked.text, rect })}
        onSearch={() => {
          setFloating(null)
          setQuery(marked.text.replace(/\s+/g, ' ').slice(0, 120))
          setPanel('search')
        }}
        onSpeak={() => {
          setFloating(null)
          engine?.clearSelection()
          void player?.start(marked.section, marked.start)
        }}
      />
    )
  }

  const desk = DESKS[settings.book3d.desk]
  const { dark: darkPage } = style.colors
  const background = in3d ? desk.backdrop : info.fixedLayout ? undefined : style.colors.background
  const ink = in3d ? desk.ink : info.fixedLayout ? undefined : style.colors.text

  return (
    <div
      className="reader"
      data-chrome={chromeVisible || undefined}
      data-dark={darkPage || undefined}
      style={{ '--page': background, '--ink': ink } as React.CSSProperties}
      onPointerDown={(event) => !(event.target as Element).closest('[data-floating]') && closeOverlays()}
      onPointerMove={(event) => setNearEdge(event.clientY < 72 || event.clientY > window.innerHeight - 72)}
    >
      <header className="reader-toolbar" data-floating>
        <div className="toolbar-group">
          <a className="icon-button" href={hrefOf({ name: 'home' })} aria-label="Library" title="Library">
            <Library />
          </a>
          <button
            className="icon-button"
            aria-label="Contents"
            title="Contents"
            aria-pressed={panel === 'contents' && tab !== 'notes'}
            onClick={() => {
              if (tab === 'notes') setTab('contents')
              if (tab !== 'notes' || panel !== 'contents') togglePanel('contents')
            }}
          >
            <TableOfContents />
          </button>
          <button
            className="icon-button"
            aria-label="Highlights and notes"
            title="Highlights and notes"
            aria-pressed={panel === 'contents' && tab === 'notes'}
            onClick={() => {
              if (tab !== 'notes') setTab('notes')
              if (tab === 'notes' || panel !== 'contents') togglePanel('contents')
            }}
          >
            <NotebookPen />
          </button>
          {source instanceof EpubBook && (
            <button
              className="icon-button"
              aria-label="Export PDF"
              title="Export PDF"
              onClick={() => {
                closeOverlays()
                setPreviewOpen(true)
              }}
            >
              <FileDown />
            </button>
          )}
        </div>
        <h1 title={book.title}>{chromeVisible ? book.title : (chapter?.label ?? book.title)}</h1>
        <div className="toolbar-group end">
          {canSpeak && (
            <button
              className="icon-button"
              aria-label="Read aloud"
              title="Read aloud"
              aria-pressed={speech !== 'stopped'}
              onClick={() => {
                if (speech !== 'stopped') player?.stop()
                else if (location) void player?.start(location.section, location.start)
              }}
            >
              <Headphones />
            </button>
          )}
          <button
            className="icon-button"
            aria-label="3D book"
            title="3D book"
            aria-pressed={in3d}
            onClick={() => settings.update({ layout: in3d ? 'paged' : 'book' })}
          >
            <Box />
          </button>
          <button
            className="icon-button"
            aria-label="Full screen"
            title="Full screen"
            onClick={() => void (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen?.())}
          >
            <Maximize />
          </button>
          <button
            className="icon-button"
            aria-label="Themes and settings"
            title="Themes and settings"
            aria-pressed={panel === 'appearance'}
            onClick={() => togglePanel('appearance')}
          >
            <ALargeSmall />
          </button>
          <button
            className="icon-button"
            aria-label="Search in book"
            title="Search in book"
            aria-pressed={panel === 'search'}
            onClick={() => togglePanel('search')}
          >
            <Search />
          </button>
          <button
            className="icon-button bookmark-button"
            aria-label={visibleBookmarks.length ? 'Remove bookmark' : 'Bookmark this page'}
            title={visibleBookmarks.length ? 'Remove bookmark' : 'Bookmark this page'}
            aria-pressed={visibleBookmarks.length > 0}
            onClick={() => void toggleBookmark()}
          >
            <Bookmark />
          </button>
        </div>
      </header>

      <div className="reader-stage">
        <div ref={hostRef} className="reader-host" />
        {turnsPages && location && (
          <>
            <button
              className="turn-button left"
              aria-label={info.rtl ? 'Next page' : 'Previous page'}
              disabled={info.rtl ? location.atBookEnd : location.atBookStart}
              onClick={() => void (info.rtl ? engine?.next() : engine?.previous())}
            >
              <ChevronLeft />
            </button>
            <button
              className="turn-button right"
              aria-label={info.rtl ? 'Previous page' : 'Next page'}
              disabled={info.rtl ? location.atBookStart : location.atBookEnd}
              onClick={() => void (info.rtl ? engine?.previous() : engine?.next())}
            >
              <ChevronRight />
            </button>
          </>
        )}
        {busy && <LoaderCircle className="stage-spinner spin" aria-label="Loading" />}
        {location?.atBookEnd && !book.finishedAt && (
          <div className="finish-card" data-floating>
            <span>You reached the end.</span>
            <button
              className="button primary"
              onClick={() => void useLibrary.getState().updateBook(book.id, { finishedAt: Date.now(), wantToRead: false })}
            >
              Mark as Finished
            </button>
          </div>
        )}
      </div>

      <Footer
        page={firstPage}
        pagesOnScreen={location?.pagesOnScreen ?? 1}
        total={total}
        rtl={info.rtl}
        pagesLeft={pagesLeft}
        backPage={last ? pageOf(last.section, last.offset) : null}
        labelOf={labelOfPage}
        onBack={goBack}
        onPage={(page) => jump(targetOfPage(page))}
      />

      {panel === 'contents' && (
        <ContentsPanel
          book={book}
          tab={tab}
          onTab={setTab}
          chapters={chapters}
          currentChapter={chapterIndex}
          bookmarks={bookmarks}
          highlights={highlights}
          pageOf={pageOf}
          onGo={(section, offset) => jump({ section, offset })}
          onChapter={({ section, fragment }) => {
            jump(fragment ? { section, fragment } : { section, offset: 0 })
            setPanel(null)
          }}
          onRemove={remove}
        />
      )}
      {panel === 'search' && (
        <SearchPanel
          source={source}
          query={query}
          onQuery={setQuery}
          chapters={chapters}
          pageOf={pageOf}
          onGo={(result: SearchResult) => {
            engine?.setMark('search', result)
            jump({ section: result.section, offset: result.start })
          }}
        />
      )}
      {panel === 'appearance' && <AppearancePanel settings={settings} dark={dark} fixedLayout={info.fixedLayout} onZoom={zoom} />}
      {speech !== 'stopped' && player && <SpeechBar player={player} status={speech} language={info.language} />}

      {renderMarkCard()}
      {floating?.kind === 'lookup' && <LookUpCard rect={floating.rect} text={floating.text} language={info.language} />}
      {floating?.kind === 'note' && (
        <FloatingCard rect={floating.rect} className="note-card" label="Note">
          <p>{floating.text}</p>
          <button
            className="button"
            onClick={() => {
              const { target } = floating
              setFloating(null)
              jump(target)
            }}
          >
            Go to Note
          </button>
        </FloatingCard>
      )}
      {image && <ImageViewer {...image} onClose={() => setImage(null)} />}
      {previewOpen && source instanceof EpubBook && (
        <PdfPreview source={source} title={book.title} author={book.author} onClose={() => setPreviewOpen(false)} />
      )}
    </div>
  )
}

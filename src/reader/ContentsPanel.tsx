import { Copy, Download, Trash2 } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { toast } from 'sonner'
import { HIGHLIGHT_COLORS } from '../engine/types'
import { download } from '../library/actions'
import type { Book, Bookmark, Highlight, HighlightColor } from '../types'
import { chapterIndexAt, type Chapter } from './useContents'

export type ContentsTab = 'contents' | 'bookmarks' | 'notes'

interface ContentsPanelProps {
  book: Book
  tab: ContentsTab
  onTab: (tab: ContentsTab) => void
  chapters: Chapter[]
  currentChapter: number
  bookmarks: Bookmark[]
  highlights: Highlight[]
  pageOf: (section: number, offset: number) => number
  onGo: (section: number, offset: number) => void
  onChapter: (chapter: Chapter) => void
  onRemove: (id: string) => void
}

const TABS: { id: ContentsTab; label: string }[] = [
  { id: 'contents', label: 'Contents' },
  { id: 'bookmarks', label: 'Bookmarks' },
  { id: 'notes', label: 'Highlights & Notes' },
]

function notesAsMarkdown(book: Book, highlights: Highlight[], chapterOf: (item: Highlight) => string) {
  const lines = [`# ${book.title}`, '', book.author, '']
  let chapter = ''
  for (const highlight of highlights) {
    const name = chapterOf(highlight)
    if (name !== chapter) lines.push(`## ${name}`, '')
    chapter = name
    lines.push(...highlight.text.split('\n').map((line) => `> ${line}`), '')
    if (highlight.note) lines.push(highlight.note, '')
  }
  return lines.join('\n')
}

export function ContentsPanel(props: ContentsPanelProps) {
  const { book, tab, chapters, currentChapter, bookmarks, highlights, pageOf } = props
  const [color, setColor] = useState<HighlightColor | null>(null)
  const currentRef = useRef<HTMLButtonElement>(null)
  const chapterOf = (item: { section: number; start: number }) =>
    chapters[chapterIndexAt(chapters, item.section, item.start)]?.label ?? book.title
  const shown = color ? highlights.filter((highlight) => highlight.color === color) : highlights

  useEffect(() => {
    if (tab === 'contents') currentRef.current?.scrollIntoView({ block: 'center' })
  }, [tab])

  const markdown = () => notesAsMarkdown(book, shown, chapterOf)

  return (
    <aside className="panel panel-left" aria-label="Contents" data-floating>
      <div className="segmented wide" role="tablist">
        {TABS.map(({ id, label }) => (
          <button key={id} role="tab" aria-selected={tab === id} aria-pressed={tab === id} onClick={() => props.onTab(id)}>
            {label}
          </button>
        ))}
      </div>

      {tab === 'contents' && (
        <ol className="panel-list">
          {!chapters.length && <p className="panel-empty">This book has no table of contents.</p>}
          {chapters.map((chapter, index) => (
            <li key={chapter.id}>
              <button
                ref={index === currentChapter ? currentRef : undefined}
                className="chapter"
                aria-current={index === currentChapter || undefined}
                style={{ paddingInlineStart: 12 + chapter.depth * 18 }}
                onClick={() => props.onChapter(chapter)}
              >
                <span>{chapter.label}</span>
                <span className="muted">{pageOf(chapter.section, chapter.offset)}</span>
              </button>
            </li>
          ))}
        </ol>
      )}

      {tab === 'bookmarks' && (
        <ol className="panel-list">
          {!bookmarks.length && <p className="panel-empty">Press the bookmark button on a page to save it here.</p>}
          {bookmarks.map((bookmark) => (
            <li key={bookmark.id} className="annotation">
              <button className="annotation-body" onClick={() => props.onGo(bookmark.section, bookmark.start)}>
                <small>
                  {chapterOf(bookmark)}, page {pageOf(bookmark.section, bookmark.start)}
                </small>
                <span>{bookmark.text || 'Page without text'}</span>
              </button>
              <button className="icon-button small" aria-label="Remove bookmark" onClick={() => props.onRemove(bookmark.id)}>
                <Trash2 />
              </button>
            </li>
          ))}
        </ol>
      )}

      {tab === 'notes' && (
        <>
          <div className="notes-tools">
            {HIGHLIGHT_COLORS.map((item) => (
              <button
                key={item}
                className="color-dot"
                data-color={item}
                aria-pressed={color === item}
                aria-label={`Show only ${item}`}
                onClick={() => setColor(color === item ? null : item)}
              >
                {item === 'underline' && 'A'}
              </button>
            ))}
            <span className="spacer" />
            <button
              className="icon-button small"
              title="Copy notes"
              aria-label="Copy notes"
              disabled={!shown.length}
              onClick={() => void navigator.clipboard.writeText(markdown()).then(() => toast.success('Notes copied'))}
            >
              <Copy />
            </button>
            <button
              className="icon-button small"
              title="Save notes as a file"
              aria-label="Save notes as a file"
              disabled={!shown.length}
              onClick={() => download(new Blob([markdown()], { type: 'text/markdown' }), `${book.title} notes.md`)}
            >
              <Download />
            </button>
          </div>
          <ol className="panel-list">
            {!shown.length && <p className="panel-empty">Select text in the book to highlight it or add a note.</p>}
            {shown.map((highlight) => (
              <li key={highlight.id} className="annotation" data-color={highlight.color}>
                <button className="annotation-body" onClick={() => props.onGo(highlight.section, highlight.start)}>
                  <small>
                    {chapterOf(highlight)}, page {pageOf(highlight.section, highlight.start)}
                  </small>
                  <span>{highlight.text}</span>
                  {highlight.note && <em>{highlight.note}</em>}
                </button>
                <button className="icon-button small" aria-label="Remove highlight" onClick={() => props.onRemove(highlight.id)}>
                  <Trash2 />
                </button>
              </li>
            ))}
          </ol>
        </>
      )}
    </aside>
  )
}

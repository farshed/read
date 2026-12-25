import { Check, MoreHorizontal } from 'lucide-react'
import { useState, type DragEvent, type MouseEvent } from 'react'
import { hrefOf } from '../route'
import type { Book } from '../types'
import { BookContextMenu, BookDropdown } from './BookMenu'
import { Cover } from './Cover'
import { BOOK_DRAG_TYPE } from './drag'

function statusOf(book: Book) {
  if (book.finishedAt) return 'Finished'
  if (!book.openedAt) return 'New'
  return `${Math.round(book.progress * 100)}%`
}

interface BookShelfProps {
  books: Book[]
  view: 'grid' | 'list'
  collectionId?: string
  onReorder?: (ids: string[]) => void
}

export function BookShelf({ books, view, collectionId, onReorder }: BookShelfProps) {
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [anchor, setAnchor] = useState<number | null>(null)
  const [dropId, setDropId] = useState<string | null>(null)
  const selection = books.filter((book) => selected.has(book.id))

  const toggle = (index: number, range: boolean) => {
    const next = new Set(selected)
    if (range && anchor !== null) {
      for (let i = Math.min(anchor, index); i <= Math.max(anchor, index); i++) next.add(books[i].id)
    } else if (!next.delete(books[index].id)) {
      next.add(books[index].id)
    }
    setAnchor(index)
    setSelected(next)
  }

  const onClick = (event: MouseEvent, index: number) => {
    if (!event.metaKey && !event.ctrlKey && !event.shiftKey && !selection.length) return
    event.preventDefault()
    toggle(index, event.shiftKey)
  }

  const targetsOf = (book: Book) => (selected.has(book.id) ? selection : [book])

  const onDragStart = (event: DragEvent, book: Book) => {
    event.dataTransfer.setData(BOOK_DRAG_TYPE, JSON.stringify(targetsOf(book).map((item) => item.id)))
    event.dataTransfer.effectAllowed = 'copyMove'
  }

  const onDrop = (event: DragEvent, target: Book) => {
    setDropId(null)
    const data = event.dataTransfer.getData(BOOK_DRAG_TYPE)
    if (!data || !onReorder) return
    event.preventDefault()
    const moved: string[] = JSON.parse(data)
    if (moved.includes(target.id)) return
    const ids = books.map((book) => book.id)
    const movingForward = ids.indexOf(moved[0]) < ids.indexOf(target.id)
    const rest = ids.filter((id) => !moved.includes(id))
    rest.splice(rest.indexOf(target.id) + (movingForward ? 1 : 0), 0, ...moved)
    onReorder(rest)
  }

  return (
    <>
      <ul className={view === 'grid' ? 'book-grid' : 'book-list'}>
        {books.map((book, index) => {
          const status = statusOf(book)
          const isSelected = selected.has(book.id)
          return (
            <BookContextMenu key={book.id} books={targetsOf(book)} collectionId={collectionId}>
              <li
                className="book"
                data-selected={isSelected || undefined}
                data-drop={dropId === book.id || undefined}
                draggable
                onDragStart={(event) => onDragStart(event, book)}
                onDragOver={(event) => {
                  if (!onReorder || !event.dataTransfer.types.includes(BOOK_DRAG_TYPE)) return
                  event.preventDefault()
                  setDropId(book.id)
                }}
                onDragLeave={() => setDropId(null)}
                onDrop={(event) => onDrop(event, book)}
              >
                <a
                  className="book-link"
                  href={hrefOf({ name: 'book', id: book.id })}
                  draggable={false}
                  aria-label={`${book.title} by ${book.author}`}
                  onClick={(event) => onClick(event, index)}
                >
                  <span className="book-cover">
                    <Cover book={book} />
                    {isSelected && (
                      <span className="book-check">
                        <Check />
                      </span>
                    )}
                  </span>
                  {view === 'list' && (
                    <span className="book-text">
                      <strong>{book.title}</strong>
                      <span>{book.author}</span>
                    </span>
                  )}
                </a>
                <div className="book-footer">
                  {view === 'list' && book.openedAt && (
                    <span className="book-date">{new Date(book.openedAt).toLocaleDateString()}</span>
                  )}
                  <span className="book-status" data-new={status === 'New' || undefined}>
                    {status}
                  </span>
                  <BookDropdown books={targetsOf(book)} collectionId={collectionId}>
                    <button className="icon-button small" aria-label={`Options for ${book.title}`}>
                      <MoreHorizontal />
                    </button>
                  </BookDropdown>
                </div>
              </li>
            </BookContextMenu>
          )
        })}
      </ul>
      {selection.length > 0 && (
        <div className="selection-bar">
          <span>{selection.length} selected</span>
          <button className="button" onClick={() => setSelected(new Set(books.map((book) => book.id)))}>
            Select All
          </button>
          <BookDropdown books={selection} collectionId={collectionId}>
            <button className="button">Actions</button>
          </BookDropdown>
          <button className="button primary" onClick={() => setSelected(new Set())}>
            Done
          </button>
        </div>
      )}
    </>
  )
}

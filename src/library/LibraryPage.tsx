import { DropdownMenu } from 'radix-ui'
import { ArrowUpDown, Check, LayoutGrid, List } from 'lucide-react'
import type { LibraryFilter, Route } from '../route'
import { useLibrary } from '../store/library'
import { useSettings, type SortKey } from '../store/settings'
import type { Book } from '../types'
import { BookShelf } from './BookShelf'
import { EmptyLibrary } from './EmptyLibrary'
import { matchesQuery, sortBooks } from './sort'

const FILTERS: Record<LibraryFilter, { title: string; empty: string; matches: (book: Book) => boolean }> = {
  all: { title: 'All', empty: '', matches: () => true },
  reading: {
    title: 'Reading Now',
    empty: 'Books you started show up here.',
    matches: (book) => Boolean(book.openedAt && !book.finishedAt),
  },
  want: {
    title: 'Want to Read',
    empty: 'Use the menu on a book to add it to Want to Read.',
    matches: (book) => book.wantToRead,
  },
  pdfs: {
    title: 'PDFs',
    empty: 'PDF files you add show up here.',
    matches: (book) => book.format === 'pdf',
  },
  finished: {
    title: 'Finished',
    empty: 'Books you finish show up here.',
    matches: (book) => Boolean(book.finishedAt),
  },
}

const SORTS: { key: SortKey; label: string }[] = [
  { key: 'recent', label: 'Recent' },
  { key: 'title', label: 'Title' },
  { key: 'author', label: 'Author' },
  { key: 'manual', label: 'Manually' },
]

export function LibraryPage({ route, query }: { route: Exclude<Route, { name: 'book' }>; query: string }) {
  const allBooks = useLibrary((state) => state.books)
  const collections = useLibrary((state) => state.collections)
  const { sort, libraryView, manualOrder, update } = useSettings()

  if (!allBooks.length) return <EmptyLibrary />

  const collection = !query && route.name === 'collection' ? collections.find((item) => item.id === route.id) : undefined
  const filter = FILTERS[!query && route.name === 'library' ? route.filter : 'all']
  const matching = query
    ? allBooks.filter((book) => matchesQuery(book, query))
    : allBooks.filter((book) => (collection ? collection.bookIds.includes(book.id) : filter.matches(book)))
  const books = sortBooks(matching, sort, collection ? collection.bookIds : manualOrder)

  const title = query ? `Results for “${query}”` : (collection?.name ?? filter.title)
  const empty = query ? 'No books match your search.' : collection ? 'Drag books onto this collection to add them.' : filter.empty
  const canReorder = sort === 'manual' && !query && (collection || (route.name === 'library' && route.filter === 'all'))

  const reorder = (ids: string[]) => {
    if (collection) void useLibrary.getState().updateCollection(collection.id, { bookIds: ids })
    else update({ manualOrder: ids })
  }

  return (
    <section className="library-page">
      <header className="page-header">
        <h1>{title}</h1>
        <span className="page-count">{books.length === 1 ? '1 book' : `${books.length} books`}</span>
        <span className="spacer" />
        <DropdownMenu.Root>
          <DropdownMenu.Trigger className="button">
            <ArrowUpDown /> {SORTS.find((item) => item.key === sort)?.label}
          </DropdownMenu.Trigger>
          <DropdownMenu.Portal>
            <DropdownMenu.Content className="menu" align="end">
              <DropdownMenu.RadioGroup value={sort} onValueChange={(value) => update({ sort: value as SortKey })}>
                {SORTS.map((item) => (
                  <DropdownMenu.RadioItem key={item.key} value={item.key} className="menu-item checkable">
                    <DropdownMenu.ItemIndicator>
                      <Check />
                    </DropdownMenu.ItemIndicator>
                    {item.label}
                  </DropdownMenu.RadioItem>
                ))}
              </DropdownMenu.RadioGroup>
            </DropdownMenu.Content>
          </DropdownMenu.Portal>
        </DropdownMenu.Root>
        <div className="segmented" role="group" aria-label="View">
          <button aria-pressed={libraryView === 'grid'} aria-label="Grid" onClick={() => update({ libraryView: 'grid' })}>
            <LayoutGrid />
          </button>
          <button aria-pressed={libraryView === 'list'} aria-label="List" onClick={() => update({ libraryView: 'list' })}>
            <List />
          </button>
        </div>
      </header>
      {books.length ? (
        <BookShelf books={books} view={libraryView} collectionId={collection?.id} onReorder={canReorder ? reorder : undefined} />
      ) : (
        <p className="page-empty">{empty}</p>
      )}
    </section>
  )
}

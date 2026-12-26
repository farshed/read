import { DropdownMenu } from 'radix-ui'
import { BookCheck, BookOpenText, Bookmark, FileText, House, Library, List, MoreHorizontal, Plus, Search } from 'lucide-react'
import { useState, type DragEvent, type ReactNode } from 'react'
import { hrefOf, navigate, type Route } from '../route'
import { useLibrary } from '../store/library'
import type { Collection } from '../types'
import { openDialog } from './dialogStore'
import { BOOK_DRAG_TYPE } from './drag'

interface SidebarProps {
  route: Route
  query: string
  onQuery: (query: string) => void
  onNavigate: () => void
}

export function Sidebar({ route, query, onQuery, onNavigate }: SidebarProps) {
  const collections = useLibrary((state) => state.collections)
  const link = (target: Route, icon: ReactNode, label: string) => (
    <a
      className="sidebar-link"
      href={hrefOf(target)}
      aria-current={!query && hrefOf(route) === hrefOf(target) ? 'page' : undefined}
      onClick={() => {
        onQuery('')
        onNavigate()
      }}
    >
      {icon}
      <span>{label}</span>
    </a>
  )

  return (
    <nav className="sidebar" aria-label="Library">
      <label className="search-field">
        <Search />
        <input type="search" placeholder="Search" value={query} onChange={(event) => onQuery(event.target.value)} aria-label="Search library" />
      </label>
      {link({ name: 'home' }, <House />, 'Home')}
      <h2>Library</h2>
      {link({ name: 'library', filter: 'all' }, <Library />, 'All')}
      {link({ name: 'library', filter: 'reading' }, <BookOpenText />, 'Reading Now')}
      {link({ name: 'library', filter: 'want' }, <Bookmark />, 'Want to Read')}
      {link({ name: 'library', filter: 'finished' }, <BookCheck />, 'Finished')}
      {link({ name: 'library', filter: 'pdfs' }, <FileText />, 'PDFs')}
      <h2>My Collections</h2>
      {collections.map((collection) => (
        <CollectionRow key={collection.id} collection={collection}>
          {link({ name: 'collection', id: collection.id }, <List />, collection.name)}
        </CollectionRow>
      ))}
      <button className="sidebar-link" onClick={() => openDialog({ kind: 'collection' })}>
        <Plus />
        <span>New Collection</span>
      </button>
    </nav>
  )
}

function CollectionRow({ collection, children }: { collection: Collection; children: ReactNode }) {
  const [over, setOver] = useState(false)
  const accepts = (event: DragEvent) => event.dataTransfer.types.includes(BOOK_DRAG_TYPE)

  const remove = () => {
    if (window.location.hash === hrefOf({ name: 'collection', id: collection.id })) navigate({ name: 'library', filter: 'all' })
    void useLibrary.getState().removeCollection(collection.id)
  }

  return (
    <div
      className="sidebar-row"
      data-drop={over || undefined}
      onDragOver={(event) => {
        if (!accepts(event)) return
        event.preventDefault()
        setOver(true)
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(event) => {
        setOver(false)
        if (!accepts(event)) return
        event.preventDefault()
        void useLibrary.getState().addToCollection(collection.id, JSON.parse(event.dataTransfer.getData(BOOK_DRAG_TYPE)))
      }}
    >
      {children}
      <DropdownMenu.Root>
        <DropdownMenu.Trigger asChild>
          <button className="icon-button small" aria-label={`Options for ${collection.name}`}>
            <MoreHorizontal />
          </button>
        </DropdownMenu.Trigger>
        <DropdownMenu.Portal>
          <DropdownMenu.Content className="menu" align="start" collisionPadding={8}>
            <DropdownMenu.Item className="menu-item" onSelect={() => openDialog({ kind: 'collection', id: collection.id })}>
              Rename…
            </DropdownMenu.Item>
            <DropdownMenu.Item className="menu-item danger" onSelect={remove}>
              Delete Collection
            </DropdownMenu.Item>
          </DropdownMenu.Content>
        </DropdownMenu.Portal>
      </DropdownMenu.Root>
    </div>
  )
}

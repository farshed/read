import { ContextMenu, DropdownMenu } from 'radix-ui'
import {
  BookmarkPlus, BookOpen, CheckCircle2, Circle, Download, ExternalLink, FolderMinus, FolderPlus, Info, Plus, Trash2,
} from 'lucide-react'
import type { ReactNode } from 'react'
import { hrefOf, navigate } from '../route'
import { useLibrary } from '../store/library'
import type { Book } from '../types'
import { saveCopy, setFinished, setWantToRead } from './actions'
import { openDialog } from './dialogStore'

type MenuParts = typeof DropdownMenu

function BookMenuItems({ menu: Menu, books, collectionId }: { menu: MenuParts; books: Book[]; collectionId?: string }) {
  const collections = useLibrary((state) => state.collections)
  const ids = books.map((book) => book.id)
  const [single] = books.length === 1 ? books : []
  const finished = books.every((book) => book.finishedAt)
  const wanted = books.every((book) => book.wantToRead)

  return (
    <>
      {single && (
        <>
          <Menu.Item className="menu-item" onSelect={() => navigate({ name: 'book', id: single.id })}>
            <BookOpen /> Open
          </Menu.Item>
          <Menu.Item className="menu-item" onSelect={() => window.open(hrefOf({ name: 'book', id: single.id }), '_blank')}>
            <ExternalLink /> Open in New Tab
          </Menu.Item>
          <Menu.Separator className="menu-separator" />
        </>
      )}
      <Menu.Item className="menu-item" onSelect={() => setWantToRead(books, !wanted)}>
        <BookmarkPlus /> {wanted ? 'Remove from Want to Read' : 'Add to Want to Read'}
      </Menu.Item>
      <Menu.Item className="menu-item" onSelect={() => setFinished(books, !finished)}>
        {finished ? <Circle /> : <CheckCircle2 />} {finished ? 'Mark as Still Reading' : 'Mark as Finished'}
      </Menu.Item>
      <Menu.Sub>
        <Menu.SubTrigger className="menu-item">
          <FolderPlus /> Add to Collection
        </Menu.SubTrigger>
        <Menu.Portal>
          <Menu.SubContent className="menu" collisionPadding={8}>
            {collections.map((collection) => (
              <Menu.Item
                key={collection.id}
                className="menu-item"
                onSelect={() => void useLibrary.getState().addToCollection(collection.id, ids)}
              >
                {collection.name}
              </Menu.Item>
            ))}
            {collections.length > 0 && <Menu.Separator className="menu-separator" />}
            <Menu.Item className="menu-item" onSelect={() => openDialog({ kind: 'collection', bookIds: ids })}>
              <Plus /> New Collection…
            </Menu.Item>
          </Menu.SubContent>
        </Menu.Portal>
      </Menu.Sub>
      {collectionId && (
        <Menu.Item
          className="menu-item"
          onSelect={() => void useLibrary.getState().removeFromCollection(collectionId, ids)}
        >
          <FolderMinus /> Remove from Collection
        </Menu.Item>
      )}
      <Menu.Separator className="menu-separator" />
      {single && (
        <>
          <Menu.Item className="menu-item" onSelect={() => openDialog({ kind: 'info', bookId: single.id })}>
            <Info /> Book Info…
          </Menu.Item>
          <Menu.Item className="menu-item" onSelect={() => void saveCopy(single)}>
            <Download /> Save a Copy
          </Menu.Item>
          <Menu.Separator className="menu-separator" />
        </>
      )}
      <Menu.Item className="menu-item danger" onSelect={() => openDialog({ kind: 'remove', bookIds: ids })}>
        <Trash2 /> Remove…
      </Menu.Item>
    </>
  )
}

interface BookMenuProps {
  books: Book[]
  collectionId?: string
  children: ReactNode
}

export function BookDropdown({ books, collectionId, children }: BookMenuProps) {
  return (
    <DropdownMenu.Root>
      <DropdownMenu.Trigger asChild>{children}</DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content className="menu" align="end" collisionPadding={8}>
          <BookMenuItems menu={DropdownMenu} books={books} collectionId={collectionId} />
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  )
}

export function BookContextMenu({ books, collectionId, children }: BookMenuProps) {
  return (
    <ContextMenu.Root>
      <ContextMenu.Trigger asChild>{children}</ContextMenu.Trigger>
      <ContextMenu.Portal>
        <ContextMenu.Content className="menu" collisionPadding={8}>
          <BookMenuItems menu={ContextMenu as unknown as MenuParts} books={books} collectionId={collectionId} />
        </ContextMenu.Content>
      </ContextMenu.Portal>
    </ContextMenu.Root>
  )
}

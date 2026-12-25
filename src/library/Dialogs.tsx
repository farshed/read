import { Dialog } from 'radix-ui'
import { useState, type FormEvent, type ReactNode } from 'react'
import { useLibrary } from '../store/library'
import { useSettings } from '../store/settings'
import type { Book } from '../types'
import { Cover } from './Cover'
import { closeDialog, useDialogs } from './dialogStore'

export function Dialogs() {
  const request = useDialogs((state) => state.request)
  return (
    <Dialog.Root open={request !== null} onOpenChange={(open) => !open && closeDialog()}>
      <Dialog.Portal>
        <Dialog.Overlay className="dialog-overlay" />
        <Dialog.Content className="dialog" aria-describedby={undefined}>
          {request?.kind === 'collection' && <CollectionForm id={request.id} bookIds={request.bookIds} />}
          {request?.kind === 'remove' && <RemoveForm bookIds={request.bookIds} />}
          {request?.kind === 'info' && <InfoForm bookId={request.bookId} />}
          {request?.kind === 'goals' && <GoalsForm />}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}

function Buttons({ children }: { children: ReactNode }) {
  return (
    <div className="dialog-buttons">
      <Dialog.Close className="button">Cancel</Dialog.Close>
      {children}
    </div>
  )
}

function CollectionForm({ id, bookIds = [] }: { id?: string; bookIds?: string[] }) {
  const existing = useLibrary((state) => state.collections.find((collection) => collection.id === id))
  const [name, setName] = useState(existing?.name ?? '')

  const submit = (event: FormEvent) => {
    event.preventDefault()
    const { createCollection, updateCollection } = useLibrary.getState()
    void (existing ? updateCollection(existing.id, { name: name.trim() }) : createCollection(name.trim(), bookIds))
    closeDialog()
  }

  return (
    <form onSubmit={submit}>
      <Dialog.Title className="dialog-title">{existing ? 'Rename Collection' : 'New Collection'}</Dialog.Title>
      <label className="field">
        <span>
          Name <b className="required">*</b>
        </span>
        <input value={name} onChange={(event) => setName(event.target.value)} required autoFocus maxLength={80} />
      </label>
      <Buttons>
        <button className="button primary" disabled={!name.trim()}>
          {existing ? 'Save' : 'Create'}
        </button>
      </Buttons>
    </form>
  )
}

function RemoveForm({ bookIds }: { bookIds: string[] }) {
  const books = useLibrary((state) => state.books)
  const [first] = books.filter((book) => bookIds.includes(book.id))
  const remove = () => {
    void useLibrary.getState().removeBooks(bookIds)
    closeDialog()
  }
  return (
    <>
      <Dialog.Title className="dialog-title">
        {bookIds.length === 1 ? `Remove “${first?.title}”?` : `Remove ${bookIds.length} books?`}
      </Dialog.Title>
      <p className="dialog-text">This also deletes the bookmarks, highlights and notes. You cannot undo it.</p>
      <Buttons>
        <button className="button danger" onClick={remove}>
          Remove
        </button>
      </Buttons>
    </>
  )
}

function InfoForm({ bookId }: { bookId: string }) {
  const book = useLibrary((state) => state.books.find((item) => item.id === bookId))
  return book ? <InfoFields book={book} /> : null
}

function InfoFields({ book }: { book: Book }) {
  const [title, setTitle] = useState(book.title)
  const [author, setAuthor] = useState(book.author)
  const [cover, setCover] = useState(book.cover)

  const submit = (event: FormEvent) => {
    event.preventDefault()
    void useLibrary.getState().updateBook(book.id, { title: title.trim(), author: author.trim() || 'Unknown Author', cover })
    closeDialog()
  }
  const facts = [
    ['Publisher', book.publisher],
    ['Published', book.published?.slice(0, 10)],
    ['Language', book.language],
    ['Subjects', book.subjects.slice(0, 6).join(', ')],
    ['Size', `${(book.size / 1_000_000).toFixed(1)} MB`],
    ['Added', new Date(book.addedAt).toLocaleDateString()],
  ].filter(([, value]) => value)

  return (
    <form onSubmit={submit} className="info-form">
      <Dialog.Title className="dialog-title">Book Info</Dialog.Title>
      <div className="info-top">
        <label className="info-cover" title="Change cover">
          <Cover book={{ ...book, cover, title, author }} />
          <span>Change Cover</span>
          <input
            type="file"
            accept="image/*"
            className="visually-hidden"
            onChange={(event) => setCover(event.target.files?.[0] ?? cover)}
          />
        </label>
        <div className="info-fields">
          <label className="field">
            <span>
              Title <b className="required">*</b>
            </span>
            <input value={title} onChange={(event) => setTitle(event.target.value)} required />
          </label>
          <label className="field">
            <span>Author</span>
            <input value={author} onChange={(event) => setAuthor(event.target.value)} />
          </label>
        </div>
      </div>
      {book.description && <p className="info-description">{book.description}</p>}
      <dl className="info-facts">
        {facts.map(([label, value]) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
      <Buttons>
        <button className="button primary" disabled={!title.trim()}>
          Save
        </button>
      </Buttons>
    </form>
  )
}

function GoalsForm() {
  const settings = useSettings()
  const [minutes, setMinutes] = useState(settings.dailyGoalMinutes)
  const [books, setBooks] = useState(settings.yearlyGoalBooks)
  const submit = (event: FormEvent) => {
    event.preventDefault()
    settings.update({ dailyGoalMinutes: minutes, yearlyGoalBooks: books })
    closeDialog()
  }
  return (
    <form onSubmit={submit}>
      <Dialog.Title className="dialog-title">Reading Goals</Dialog.Title>
      <label className="field">
        <span>
          Minutes per day <b className="required">*</b>
        </span>
        <input type="number" min={1} max={1440} required value={minutes || ''} onChange={(event) => setMinutes(event.target.valueAsNumber)} />
      </label>
      <label className="field">
        <span>
          Books per year <b className="required">*</b>
        </span>
        <input type="number" min={1} max={999} required value={books || ''} onChange={(event) => setBooks(event.target.valueAsNumber)} />
      </label>
      <Buttons>
        <button className="button primary">Save</button>
      </Buttons>
    </form>
  )
}

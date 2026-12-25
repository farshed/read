import { useEffect, useState } from 'react'
import { EpubBook } from '../epub/book'
import { hrefOf } from '../route'
import { getFile } from '../store/db'
import { useLibrary } from '../store/library'
import { Reader } from './Reader'

type Opened = { epub: EpubBook } | { error: string } | null

export function ReaderPage({ id }: { id: string }) {
  const book = useLibrary((state) => state.books.find((item) => item.id === id))
  const [opened, setOpened] = useState<Opened>(null)
  const exists = book !== undefined

  useEffect(() => {
    if (!exists) return
    let epub: EpubBook | null = null
    let cancelled = false
    const open = async () => {
      const file = await getFile(id)
      if (!file) throw new Error('The file for this book is missing.')
      epub = await EpubBook.open(file)
      if (cancelled) epub.close()
      else setOpened({ epub })
    }
    open().catch((error: unknown) => {
      if (!cancelled) setOpened({ error: error instanceof Error ? error.message : 'This book could not be opened.' })
    })
    void useLibrary.getState().updateBook(id, { openedAt: Date.now() })
    return () => {
      cancelled = true
      epub?.close()
    }
  }, [id, exists])

  const error = book ? opened && 'error' in opened && opened.error : 'This book is not in your library.'
  if (error) {
    return (
      <div className="reader-message">
        <p>{error}</p>
        <a className="button primary" href={hrefOf({ name: 'home' })}>
          Back to Library
        </a>
      </div>
    )
  }
  if (!book || !opened || !('epub' in opened)) return <div className="reader-message" role="status">Opening…</div>
  return <Reader book={book} epub={opened.epub} />
}

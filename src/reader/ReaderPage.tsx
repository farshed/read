import { useEffect, useState } from 'react'
import { openBook } from '../books/open'
import type { BookSource } from '../books/source'
import { hrefOf } from '../route'
import { getFile } from '../store/db'
import { useLibrary } from '../store/library'
import { Reader } from './Reader'

type Opened = { source: BookSource } | { error: string } | null

export function ReaderPage({ id }: { id: string }) {
  const book = useLibrary((state) => state.books.find((item) => item.id === id))
  const [opened, setOpened] = useState<Opened>(null)
  const exists = book !== undefined
  const fileName = book?.fileName ?? ''

  useEffect(() => {
    if (!exists) return
    let source: BookSource | null = null
    let cancelled = false
    const open = async () => {
      const file = await getFile(id)
      if (!file) throw new Error('The file for this book is missing.')
      source = await openBook(file, fileName)
      if (cancelled) source.close()
      else setOpened({ source })
    }
    open().catch((error: unknown) => {
      if (!cancelled) setOpened({ error: error instanceof Error ? error.message : 'This book could not be opened.' })
    })
    void useLibrary.getState().updateBook(id, { openedAt: Date.now() })
    return () => {
      cancelled = true
      source?.close()
    }
  }, [id, exists, fileName])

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
  if (!book || !opened || !('source' in opened)) return <div className="reader-message" role="status">Opening…</div>
  return <Reader book={book} source={opened.source} />
}

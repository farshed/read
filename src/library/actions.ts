import type { Book } from '../types'
import { useLibrary } from '../store/library'
import { getFile } from '../store/db'
import { toast } from 'sonner'

export function setFinished(books: Book[], finished: boolean) {
  const { updateBook } = useLibrary.getState()
  for (const book of books) {
    void updateBook(book.id, finished ? { finishedAt: Date.now(), wantToRead: false } : { finishedAt: undefined })
  }
}

export function setWantToRead(books: Book[], wantToRead: boolean) {
  for (const book of books) void useLibrary.getState().updateBook(book.id, { wantToRead })
}

export function download(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = name
  link.click()
  window.setTimeout(() => URL.revokeObjectURL(url), 10_000)
}

export async function saveCopy(book: Book) {
  const file = await getFile(book.id)
  if (file) download(file, book.fileName)
  else toast.error('The file for this book is missing.')
}

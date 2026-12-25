import { openDB, type DBSchema } from 'idb'
import type { Annotation, Book, Collection, ReadingDay } from '../types'

interface BooksSchema extends DBSchema {
  books: { key: string; value: Book }
  files: { key: string; value: Blob }
  annotations: { key: string; value: Annotation; indexes: { book: string } }
  collections: { key: string; value: Collection }
  days: { key: string; value: ReadingDay }
}

const database = openDB<BooksSchema>('books', 1, {
  upgrade(db) {
    db.createObjectStore('books', { keyPath: 'id' })
    db.createObjectStore('files')
    db.createObjectStore('annotations', { keyPath: 'id' }).createIndex('book', 'bookId')
    db.createObjectStore('collections', { keyPath: 'id' })
    db.createObjectStore('days', { keyPath: 'date' })
  },
})

const channel = 'BroadcastChannel' in window ? new BroadcastChannel('books') : null

function announce() {
  channel?.postMessage('changed')
}

export function onOtherTabChange(listener: () => void) {
  channel?.addEventListener('message', listener)
}

export async function loadLibrary() {
  const db = await database
  const [books, collections, days] = await Promise.all([db.getAll('books'), db.getAll('collections'), db.getAll('days')])
  return { books, collections, days }
}

export async function addBook(book: Book, file: Blob) {
  const db = await database
  const tx = db.transaction(['books', 'files'], 'readwrite')
  await Promise.all([tx.objectStore('books').put(book), tx.objectStore('files').put(file, book.id), tx.done])
  announce()
}

export async function patchBook(id: string, changes: Partial<Book>): Promise<Book | undefined> {
  const db = await database
  const tx = db.transaction('books', 'readwrite')
  const current = await tx.store.get(id)
  const next = current && { ...current, ...changes }
  if (next) await tx.store.put(next)
  await tx.done
  announce()
  return next
}

export async function deleteBook(id: string) {
  const db = await database
  const tx = db.transaction(['books', 'files', 'annotations'], 'readwrite')
  const annotationIds = await tx.objectStore('annotations').index('book').getAllKeys(id)
  await Promise.all([
    tx.objectStore('books').delete(id),
    tx.objectStore('files').delete(id),
    ...annotationIds.map((key) => tx.objectStore('annotations').delete(key)),
    tx.done,
  ])
  announce()
}

export async function getFile(id: string) {
  return (await database).get('files', id)
}

export async function getAnnotations(bookId: string) {
  return (await database).getAllFromIndex('annotations', 'book', bookId)
}

export async function putAnnotation(annotation: Annotation) {
  await (await database).put('annotations', annotation)
}

export async function deleteAnnotation(id: string) {
  await (await database).delete('annotations', id)
}

export async function putCollection(collection: Collection) {
  await (await database).put('collections', collection)
  announce()
}

export async function deleteCollection(id: string) {
  await (await database).delete('collections', id)
  announce()
}

export async function addReadingSeconds(date: string, seconds: number): Promise<ReadingDay> {
  const db = await database
  const tx = db.transaction('days', 'readwrite')
  const current = await tx.store.get(date)
  const next = { date, seconds: (current?.seconds ?? 0) + seconds }
  await tx.store.put(next)
  await tx.done
  return next
}

import { create } from 'zustand'
import type { Book, Collection, ReadingDay } from '../types'
import { importBook } from '../books/import'
import { dayKey } from '../library/goals'
import * as db from './db'

interface LibraryState {
  ready: boolean
  loadError: string | null
  books: Book[]
  collections: Collection[]
  days: ReadingDay[]
  importing: number
  load(): Promise<void>
  importFiles(files: File[]): Promise<ImportReport>
  updateBook(id: string, changes: Partial<Book>): Promise<void>
  removeBooks(ids: string[]): Promise<void>
  createCollection(name: string, bookIds?: string[]): Promise<Collection>
  updateCollection(id: string, changes: Partial<Collection>): Promise<void>
  removeCollection(id: string): Promise<void>
  addToCollection(id: string, bookIds: string[]): Promise<void>
  removeFromCollection(id: string, bookIds: string[]): Promise<void>
  addReadingTime(seconds: number): Promise<void>
}

export interface ImportReport {
  added: Book[]
  duplicates: string[]
  failed: { name: string; reason: string }[]
}

export const useLibrary = create<LibraryState>()((set, get) => ({
  ready: false,
  loadError: null,
  books: [],
  collections: [],
  days: [],
  importing: 0,

  async load() {
    try {
      set({ ...(await db.loadLibrary()), ready: true, loadError: null })
    } catch {
      set({ ready: true, loadError: 'Your browser blocked storage for this site, so books cannot be saved.' })
    }
  },

  async importFiles(files) {
    const report: ImportReport = { added: [], duplicates: [], failed: [] }
    set((state) => ({ importing: state.importing + files.length }))
    void navigator.storage?.persist?.()
    for (const file of files) {
      try {
        const { book, isNew } = await importBook(file, (id) => get().books.some((item) => item.id === id))
        if (isNew) {
          await db.addBook(book, file)
          set((state) => ({ books: [...state.books, book] }))
          report.added.push(book)
        } else {
          report.duplicates.push(file.name)
        }
      } catch (error) {
        const full = error instanceof DOMException && error.name === 'QuotaExceededError'
        const reason = full ? 'There is not enough storage space.' : error instanceof Error ? error.message : 'Unknown error.'
        report.failed.push({ name: file.name, reason })
      } finally {
        set((state) => ({ importing: state.importing - 1 }))
      }
    }
    return report
  },

  async updateBook(id, changes) {
    set((state) => ({ books: state.books.map((book) => (book.id === id ? { ...book, ...changes } : book)) }))
    await db.patchBook(id, changes)
  },

  async removeBooks(ids) {
    const removed = new Set(ids)
    const affected = get().collections.filter((collection) => collection.bookIds.some((id) => removed.has(id)))
    await Promise.all(ids.map((id) => db.deleteBook(id)))
    set((state) => ({ books: state.books.filter((book) => !removed.has(book.id)) }))
    await Promise.all(affected.map((collection) => get().removeFromCollection(collection.id, ids)))
  },

  async createCollection(name, bookIds = []) {
    const collection: Collection = { id: crypto.randomUUID(), name, bookIds, createdAt: Date.now() }
    set((state) => ({ collections: [...state.collections, collection] }))
    await db.putCollection(collection)
    return collection
  },

  async updateCollection(id, changes) {
    const current = get().collections.find((collection) => collection.id === id)
    if (!current) return
    const next = { ...current, ...changes }
    set((state) => ({ collections: state.collections.map((item) => (item.id === id ? next : item)) }))
    await db.putCollection(next)
  },

  async removeCollection(id) {
    set((state) => ({ collections: state.collections.filter((collection) => collection.id !== id) }))
    await db.deleteCollection(id)
  },

  async addToCollection(id, bookIds) {
    const current = get().collections.find((collection) => collection.id === id)
    if (current) await get().updateCollection(id, { bookIds: Array.from(new Set([...current.bookIds, ...bookIds])) })
  },

  async removeFromCollection(id, bookIds) {
    const current = get().collections.find((collection) => collection.id === id)
    if (current) await get().updateCollection(id, { bookIds: current.bookIds.filter((item) => !bookIds.includes(item)) })
  },

  async addReadingTime(seconds) {
    const day = await db.addReadingSeconds(dayKey(), seconds)
    set((state) => ({ days: [...state.days.filter((item) => item.date !== day.date), day] }))
  },
}))

db.onOtherTabChange(() => void useLibrary.getState().load())

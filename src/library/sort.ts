import type { Book } from '../types'
import type { SortKey } from '../store/settings'

const collator = new Intl.Collator(undefined, { sensitivity: 'base', numeric: true })

const titleKey = (title: string) => title.replace(/^(the|a|an)\s+/i, '')
const lastName = (author: string) => {
  const first = author.split(',')[0].trim()
  return `${first.split(/\s+/).pop()} ${first}`
}

export function lastUsed(book: Book) {
  return Math.max(book.openedAt ?? 0, book.addedAt)
}

export function sortBooks(books: Book[], sort: SortKey, order: string[]): Book[] {
  const sorted = [...books]
  if (sort === 'title') return sorted.sort((a, b) => collator.compare(titleKey(a.title), titleKey(b.title)))
  if (sort === 'author') return sorted.sort((a, b) => collator.compare(lastName(a.author), lastName(b.author)))
  if (sort === 'manual') {
    const position = new Map(order.map((id, index) => [id, index]))
    return sorted.sort((a, b) => (position.get(a.id) ?? books.length) - (position.get(b.id) ?? books.length) || a.addedAt - b.addedAt)
  }
  return sorted.sort((a, b) => lastUsed(b) - lastUsed(a))
}

export function matchesQuery(book: Book, query: string) {
  const fold = (value: string) => value.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
  const text = fold(`${book.title} ${book.author}`)
  return fold(query).split(/\s+/).every((word) => text.includes(word))
}

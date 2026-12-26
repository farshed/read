export interface BookLocation {
  section: number
  offset: number
}

export type BookFormat = 'epub' | 'pdf'

export interface Book {
  id: string
  title: string
  author: string
  description?: string
  publisher?: string
  published?: string
  language?: string
  subjects: string[]
  cover?: Blob
  format?: BookFormat
  fileName: string
  size: number
  sectionLengths: number[]
  addedAt: number
  openedAt?: number
  finishedAt?: number
  wantToRead: boolean
  location?: BookLocation
  progress: number
}

export type HighlightColor = 'yellow' | 'green' | 'blue' | 'pink' | 'purple' | 'underline'

export interface Highlight {
  id: string
  bookId: string
  kind: 'highlight'
  section: number
  start: number
  end: number
  text: string
  color: HighlightColor
  note: string
  createdAt: number
}

export interface Bookmark {
  id: string
  bookId: string
  kind: 'bookmark'
  section: number
  start: number
  text: string
  createdAt: number
}

export type Annotation = Highlight | Bookmark

export interface Collection {
  id: string
  name: string
  bookIds: string[]
  createdAt: number
}

export interface ReadingDay {
  date: string
  seconds: number
}

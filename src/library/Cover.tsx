import { useCallback } from 'react'
import type { Book } from '../types'

const TINTS = ['#7b4b3a', '#2f5d62', '#4a4e8f', '#8a5a83', '#3f6b45', '#9a6a1f', '#5b5f6b', '#8b3a3a']

function tintOf(title: string) {
  let hash = 0
  for (const character of title) hash = (hash * 31 + character.codePointAt(0)!) >>> 0
  return TINTS[hash % TINTS.length]
}

export function Cover({ book }: { book: Pick<Book, 'title' | 'author' | 'cover'> }) {
  const { cover } = book
  const showCover = useCallback(
    (image: HTMLImageElement) => {
      const url = URL.createObjectURL(cover!)
      image.src = url
      return () => URL.revokeObjectURL(url)
    },
    [cover],
  )
  if (cover) return <img ref={showCover} className="cover" alt="" draggable={false} />
  return (
    <div className="cover cover-plain" style={{ background: tintOf(book.title) }}>
      <strong>{book.title}</strong>
      <span>{book.author}</span>
    </div>
  )
}

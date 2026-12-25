import { useCallback, useEffect, useMemo, useState } from 'react'
import * as db from '../store/db'
import type { Annotation, Bookmark, Highlight } from '../types'

const byPosition = (a: Annotation, b: Annotation) => a.section - b.section || a.start - b.start

export function useAnnotations(bookId: string) {
  const [items, setItems] = useState<Annotation[]>([])

  useEffect(() => {
    let cancelled = false
    void db.getAnnotations(bookId).then((loaded) => !cancelled && setItems(loaded))
    return () => {
      cancelled = true
    }
  }, [bookId])

  const save = useCallback((annotation: Annotation) => {
    setItems((current) => [...current.filter((item) => item.id !== annotation.id), annotation])
    void db.putAnnotation(annotation)
  }, [])

  const remove = useCallback((id: string) => {
    setItems((current) => current.filter((item) => item.id !== id))
    void db.deleteAnnotation(id)
  }, [])

  const highlights = useMemo(
    () => items.filter((item): item is Highlight => item.kind === 'highlight').sort(byPosition),
    [items],
  )
  const bookmarks = useMemo(
    () => items.filter((item): item is Bookmark => item.kind === 'bookmark').sort(byPosition),
    [items],
  )
  return { highlights, bookmarks, save, remove }
}

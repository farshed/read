import { useEffect, useMemo, useState } from 'react'
import type { EpubBook } from '../epub/book'
import type { TocItem } from '../epub/package'

export interface Chapter {
  id: string
  label: string
  depth: number
  section: number
  fragment: string
  offset: number
}

function flatten(epub: EpubBook, items: TocItem[], depth = 0): Chapter[] {
  return items.flatMap((item) => {
    const target = epub.tocTarget(item)
    const children = flatten(epub, item.children, depth + 1)
    if (!target) return children
    return [{ id: item.id, label: item.label, depth, ...target, offset: 0 }, ...children]
  })
}

export function useContents(epub: EpubBook): Chapter[] {
  const chapters = useMemo(() => flatten(epub, epub.info.toc), [epub])
  const [offsets, setOffsets] = useState<ReadonlyMap<string, number>>(new Map())

  useEffect(() => {
    let cancelled = false
    const locate = async () => {
      const found = new Map<string, number>()
      for (const chapter of chapters) {
        if (!chapter.fragment) continue
        const { ids } = await epub.sectionText(chapter.section)
        if (cancelled) return
        found.set(chapter.id, ids.get(chapter.fragment) ?? 0)
      }
      setOffsets(found)
    }
    locate().catch(() => undefined)
    return () => {
      cancelled = true
    }
  }, [epub, chapters])

  return useMemo(
    () => chapters.map((chapter) => ({ ...chapter, offset: offsets.get(chapter.id) ?? 0 })),
    [chapters, offsets],
  )
}

export function chapterIndexAt(chapters: Chapter[], section: number, offset: number): number {
  let found = -1
  chapters.forEach((chapter, index) => {
    if (chapter.section < section || (chapter.section === section && chapter.offset <= offset)) found = index
  })
  return found
}

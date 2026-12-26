import { Search } from 'lucide-react'
import { useEffect, useState } from 'react'
import type { BookSource, SearchResult } from '../books/source'
import { chapterIndexAt, type Chapter } from './useContents'

const LIMIT = 500

interface SearchPanelProps {
  source: BookSource
  query: string
  onQuery: (query: string) => void
  chapters: Chapter[]
  pageOf: (section: number, offset: number) => number
  onGo: (result: SearchResult) => void
}

interface SearchState {
  query: string
  results: SearchResult[]
  done: boolean
}

export function SearchPanel({ source, query, onQuery, chapters, pageOf, onGo }: SearchPanelProps) {
  const [state, setState] = useState<SearchState>({ query: '', results: [], done: true })
  const [active, setActive] = useState<SearchResult | null>(null)
  const term = query.trim()

  useEffect(() => {
    if (!term) return
    const controller = new AbortController()
    const run = async () => {
      let results: SearchResult[] = []
      for await (const batch of source.search(term, controller.signal, LIMIT)) {
        results = [...results, ...batch]
        setState({ query: term, results, done: false })
      }
      if (!controller.signal.aborted) setState({ query: term, results, done: true })
    }
    const timer = window.setTimeout(() => void run(), 200)
    return () => {
      window.clearTimeout(timer)
      controller.abort()
    }
  }, [source, term])

  const current = state.query === term && term !== ''
  const results = current ? state.results : []
  const total = results.length >= LIMIT ? `First ${LIMIT} results` : results.length === 1 ? '1 result' : `${results.length} results`

  return (
    <aside className="panel panel-right" aria-label="Search in book" data-floating>
      <label className="search-field">
        <Search />
        <input type="search" autoFocus placeholder="Search in this book" value={query} onChange={(event) => onQuery(event.target.value)} />
      </label>
      {term && (
        <p className="panel-status" role="status">
          {current && state.done ? total : `Searching… ${results.length || ''}`}
        </p>
      )}
      <ol className="panel-list">
        {results.map((result, index) => {
          const chapter = chapters[chapterIndexAt(chapters, result.section, result.start)]
          const previous = results[index - 1]
          const isNewChapter =
            !previous || chapters[chapterIndexAt(chapters, previous.section, previous.start)] !== chapter
          return (
            <li key={`${result.section}-${result.start}`}>
              {isNewChapter && chapter && <h3>{chapter.label}</h3>}
              <button
                className="search-result"
                aria-current={active === result || undefined}
                onClick={() => {
                  setActive(result)
                  onGo(result)
                }}
              >
                <span>
                  {result.before}
                  <mark>{result.match}</mark>
                  {result.after}
                </span>
                <span className="muted">{pageOf(result.section, result.start)}</span>
              </button>
            </li>
          )
        })}
      </ol>
    </aside>
  )
}

import { ExternalLink } from 'lucide-react'
import { useEffect, useState } from 'react'
import { FloatingCard } from './FloatingCard'

interface DictionaryEntry {
  phonetic?: string
  meanings: { partOfSpeech: string; definitions: { definition: string; example?: string }[] }[]
}

type Result = { term: string; entry: DictionaryEntry | null }

export function LookUpCard({ rect, text, language }: { rect: DOMRect; text: string; language?: string }) {
  const term = text.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '')
  const isWord = !/\s/.test(term) && (language ?? 'en').toLowerCase().startsWith('en')
  const [result, setResult] = useState<Result | null>(null)

  useEffect(() => {
    if (!isWord) return
    const controller = new AbortController()
    fetch(`https://api.dictionaryapi.dev/api/v2/entries/en/${encodeURIComponent(term.toLowerCase())}`, {
      signal: controller.signal,
      referrerPolicy: 'no-referrer',
    })
      .then((response) => (response.ok ? response.json() : null))
      .then((entries: DictionaryEntry[] | null) => setResult({ term, entry: entries?.[0] ?? null }))
      .catch(() => {
        if (!controller.signal.aborted) setResult({ term, entry: null })
      })
    return () => controller.abort()
  }, [term, isWord])

  const entry = result?.term === term ? result.entry : undefined
  const query = encodeURIComponent(term)
  const links = [
    ['Wikipedia', `https://en.wikipedia.org/w/index.php?search=${query}`],
    ['Web', `https://www.google.com/search?q=${query}`],
    ['Translate', `https://translate.google.com/?sl=auto&text=${query}`],
  ]

  return (
    <FloatingCard rect={rect} className="lookup-card" label={`Look up ${term}`}>
      <h3>
        {term.length > 80 ? `${term.slice(0, 80)}…` : term} {entry?.phonetic && <small>{entry.phonetic}</small>}
      </h3>
      {isWord && entry === undefined && <p className="muted">Looking up…</p>}
      {isWord && entry === null && <p className="muted">No definition found.</p>}
      {entry?.meanings.slice(0, 4).map((meaning, index) => (
        <section key={index}>
          <h4>{meaning.partOfSpeech}</h4>
          <ol>
            {meaning.definitions.slice(0, 3).map(({ definition, example }) => (
              <li key={definition}>
                {definition}
                {example && <em> “{example}”</em>}
              </li>
            ))}
          </ol>
        </section>
      ))}
      <footer>
        {links.map(([label, href]) => (
          <a key={label} href={href} target="_blank" rel="noreferrer">
            {label} <ExternalLink />
          </a>
        ))}
      </footer>
    </FloatingCard>
  )
}

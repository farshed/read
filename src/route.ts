import { useSyncExternalStore } from 'react'

export type LibraryFilter = 'all' | 'reading' | 'want' | 'finished' | 'pdfs'

export type Route =
  | { name: 'home' }
  | { name: 'library'; filter: LibraryFilter }
  | { name: 'collection'; id: string }
  | { name: 'book'; id: string }

export function hrefOf(route: Route): string {
  if (route.name === 'home') return '#/'
  if (route.name === 'library') return `#/library/${route.filter}`
  return `#/${route.name}/${encodeURIComponent(route.id)}`
}

function parse(hash: string): Route {
  const [name, value] = hash.replace(/^#\/?/, '').split('/')
  if (name === 'library') {
    const filter = (['all', 'reading', 'want', 'finished', 'pdfs'] as const).find((item) => item === value)
    return { name: 'library', filter: filter ?? 'all' }
  }
  if ((name === 'collection' || name === 'book') && value) return { name, id: decodeURIComponent(value) }
  return { name: 'home' }
}

export function navigate(route: Route) {
  window.location.hash = hrefOf(route)
}

function subscribe(listener: () => void) {
  window.addEventListener('hashchange', listener)
  return () => window.removeEventListener('hashchange', listener)
}

export function useRoute(): Route {
  const hash = useSyncExternalStore(subscribe, () => window.location.hash)
  return parse(hash)
}

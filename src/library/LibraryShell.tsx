import { FilePlus2, LoaderCircle, PanelLeft } from 'lucide-react'
import { useEffect, useState } from 'react'
import type { Route } from '../route'
import { useLibrary } from '../store/library'
import { AppearanceMenu } from './AppearanceMenu'
import { Dialogs } from './Dialogs'
import { Home } from './Home'
import { LibraryPage } from './LibraryPage'
import { Sidebar } from './Sidebar'
import { importBooks, pickBooks } from './importer'

const hasFiles = (event: DragEvent) => event.dataTransfer?.types.includes('Files') ?? false

export function LibraryShell({ route }: { route: Exclude<Route, { name: 'book' }> }) {
  const [query, setQuery] = useState('')
  const [sidebarOpen, setSidebarOpen] = useState(() => window.innerWidth >= 760)
  const [dropping, setDropping] = useState(false)
  const importing = useLibrary((state) => state.importing)
  const loadError = useLibrary((state) => state.loadError)
  const collectionId = route.name === 'collection' ? route.id : undefined

  useEffect(() => {
    document.title = 'Books'
  }, [])

  useEffect(() => {
    let depth = 0
    const controller = new AbortController()
    const options = { signal: controller.signal }
    window.addEventListener('dragenter', (event) => {
      if (!hasFiles(event)) return
      depth++
      setDropping(true)
    }, options)
    window.addEventListener('dragleave', (event) => {
      if (!hasFiles(event)) return
      depth = Math.max(0, depth - 1)
      if (!depth) setDropping(false)
    }, options)
    window.addEventListener('dragover', (event) => {
      if (hasFiles(event)) event.preventDefault()
    }, options)
    window.addEventListener('drop', (event) => {
      if (!hasFiles(event)) return
      event.preventDefault()
      depth = 0
      setDropping(false)
      void importBooks(Array.from(event.dataTransfer!.files), collectionId)
    }, options)
    return () => controller.abort()
  }, [collectionId])

  return (
    <div className="library" data-sidebar={sidebarOpen || undefined}>
      <Sidebar
        route={route}
        query={query}
        onQuery={setQuery}
        onNavigate={() => window.innerWidth < 760 && setSidebarOpen(false)}
      />
      {sidebarOpen && <div className="sidebar-scrim" onClick={() => setSidebarOpen(false)} />}
      <main className="library-main">
        <header className="library-toolbar">
          <button className="icon-button" onClick={() => setSidebarOpen(!sidebarOpen)} aria-label="Toggle sidebar">
            <PanelLeft />
          </button>
          <span className="spacer" />
          {importing > 0 && (
            <span className="importing" role="status">
              <LoaderCircle className="spin" /> Adding {importing === 1 ? '1 book' : `${importing} books`}
            </span>
          )}
          <AppearanceMenu />
          <button className="button primary" onClick={() => pickBooks(collectionId)}>
            <FilePlus2 /> Add Books
          </button>
        </header>
        {loadError && <p className="load-error">{loadError}</p>}
        {route.name === 'home' && !query ? <Home /> : <LibraryPage key={query ? 'search' : JSON.stringify(route)} route={route} query={query} />}
      </main>
      {dropping && (
        <div className="drop-overlay">
          <FilePlus2 />
          Drop EPUB or PDF files to add them
        </div>
      )}
      <Dialogs />
    </div>
  )
}

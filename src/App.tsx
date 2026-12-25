import { Suspense, lazy, useEffect } from 'react'
import { Toaster } from 'sonner'
import { LibraryShell } from './library/LibraryShell'
import { useRoute } from './route'
import { useLibrary } from './store/library'
import { useSettings } from './store/settings'

const ReaderPage = lazy(() => import('./reader/ReaderPage').then((module) => ({ default: module.ReaderPage })))

export default function App() {
  const route = useRoute()
  const ready = useLibrary((state) => state.ready)
  const appearance = useSettings((state) => state.appearance)

  useEffect(() => void useLibrary.getState().load(), [])

  useEffect(() => {
    document.documentElement.dataset.appearance = appearance
  }, [appearance])

  return (
    <>
      {ready && (
        <Suspense>
          {route.name === 'book' ? <ReaderPage key={route.id} id={route.id} /> : <LibraryShell route={route} />}
        </Suspense>
      )}
      <Toaster position="bottom-center" theme={appearance} />
    </>
  )
}

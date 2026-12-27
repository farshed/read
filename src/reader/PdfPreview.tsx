import { ChevronLeft, ChevronRight, Download, LoaderCircle, SlidersHorizontal, X, ZoomIn, ZoomOut } from 'lucide-react'
import { Dialog } from 'radix-ui'
import { useEffect, useEffectEvent, useMemo, useRef, useState } from 'react'
import { toast } from 'sonner'
import { useStore } from 'zustand'
import { sameLeaf, type Leaf } from '../book3d/leaves'
import type { LinkTarget } from '../books/source'
import { BACK_COVER, type CoverImage } from '../pdf/cover'
import type { PageLayout } from '../pdf/write'
import type { PdfStyle } from '../pdf/export'
import type { Target } from '../engine/types'
import type { EpubBook } from '../epub/book'
import { createPreviewSettings, readerStyle } from '../store/settings'
import { useMediaQuery } from '../ui/hooks'
import { AppearancePanel } from './AppearancePanel'
import { PdfCoverMenu } from './PdfCoverMenu'

interface PdfPreviewProps {
  source: EpubBook
  title: string
  author: string
  onClose: () => void
}

interface PreviewPage {
  layout: PageLayout
  leaf: Leaf
  target: Target
}

interface Preview {
  style: PdfStyle
  pages: PreviewPage[]
  progress: number
  focused?: PageLayout
  file?: { url: string; size: number }
  error?: string
}

function usePdfExport({ source, title, author }: PdfPreviewProps, style: PdfStyle) {
  const [preview, setPreview] = useState<Preview>()
  const [selection, setSelection] = useState<{ leaf: Leaf; target: Target }>()
  const currentTarget = useEffectEvent(() => selection?.target)

  useEffect(() => {
    const controller = new AbortController()
    const { signal } = controller
    const focus = currentTarget()
    const host = document.createElement('div')
    host.className = 'book-stage'
    host.inert = true
    let download: string | undefined

    const prepare = async () => {
      document.body.append(host)
      const { exportPdf } = await import('../pdf/export')
      const pages: PreviewPage[] = []
      let focused: PageLayout | undefined
      const blob = await exportPdf({
        source, title, author, style, host, signal, focus,
        onFocus(layout, leaf) {
          if (signal.aborted || !focus) return
          focused = layout
          setSelection({ leaf, target: focus })
          setPreview({ style, pages: [], progress: 0, focused })
        },
        onPage(layout, progress, leaf, target) {
          if (signal.aborted) return
          pages.push({ layout, leaf, target })
          setPreview({ style, pages: [...pages], progress, focused })
        },
      })
      if (signal.aborted) return
      download = URL.createObjectURL(blob)
      setPreview({ style, pages, progress: 1, file: { url: download, size: blob.size } })
    }

    const timer = window.setTimeout(() => {
      prepare().catch(() => {
        if (signal.aborted) return
        const error = 'Could not create the PDF. Close the preview and try again.'
        setPreview({ style, pages: [], progress: 0, error })
      }).finally(() => host.remove())
    }, 250)

    return () => {
      window.clearTimeout(timer)
      controller.abort()
      host.remove()
      if (download) URL.revokeObjectURL(download)
    }
  }, [source, title, author, style])

  const current = preview?.style === style
  const pages = preview?.pages ?? []
  const index = selection ? pages.findIndex((page) => sameLeaf(page.leaf, selection.leaf)) : 0
  const layout = pages[index]?.layout ?? preview?.focused
  const count = current ? pages.length : 0

  const select = (next: number) => {
    if (!current || !pages[next]) return
    const { leaf, target } = pages[next]
    setSelection(next === 0 ? undefined : { leaf, target })
  }

  const followLink = ({ section, fragment }: LinkTarget) => {
    const first = pages.findIndex((page) => page.leaf.section === section)
    const exact = fragment
      ? pages.findIndex((page) => page.leaf.section === section && page.layout.anchors?.some(({ id }) => id === fragment))
      : first
    if (exact >= 0) select(exact)
    else if (preview?.file) select(first)
    else toast('That page is still being prepared.')
  }

  const showCover = (side: 'front' | 'back', removing: boolean) => {
    if (side === 'front') setSelection(undefined)
    else if (!removing) setSelection({ leaf: BACK_COVER, target: BACK_COVER })
    else if (selection?.leaf.section === BACK_COVER.section) {
      if (index > 0 && current) select(index - 1)
      else setSelection(undefined)
    }
  }

  return { layout, index, count, select, followLink, showCover, current, result: current ? preview : undefined }
}

interface PageImageProps {
  layout: PageLayout
  zoom: boolean
  toggleZoom: () => void
  followLink: (target: LinkTarget) => void
}

function PageImage({ layout, zoom, toggleZoom, followLink }: PageImageProps) {
  const ref = useRef<HTMLCanvasElement>(null)
  const [failed, setFailed] = useState<PageLayout>()
  useEffect(() => {
    const controller = new AbortController()
    const { signal } = controller
    const draw = async () => {
      const { previewPage } = await import('../pdf/preview')
      const page = await previewPage(layout, signal)
      const canvas = ref.current
      if (!canvas || signal.aborted) return
      canvas.width = page.width
      canvas.height = page.height
      canvas.getContext('2d')!.drawImage(page, 0, 0)
    }
    draw().catch(() => { if (!signal.aborted) setFailed(layout) })
    return () => controller.abort()
  }, [layout])
  if (failed === layout) return <p role="alert">Could not preview this page.</p>
  const aspectRatio = layout.width / layout.height
  const width = zoom ? layout.width * 2 : `min(100%, ${100 * aspectRatio}cqh, ${layout.width * 2}px)`
  return (
    <div className="pdf-preview-page" style={{ width, aspectRatio }}>
      <canvas ref={ref} aria-label="PDF page" data-zoom={zoom || undefined} onDoubleClick={toggleZoom} />
      {layout.links?.map(({ left, top, width, height, target, label }, i) => {
        const style = {
          left: `${100 * left / layout.width}%`, top: `${100 * top / layout.height}%`,
          width: `${100 * width / layout.width}%`, height: `${100 * height / layout.height}%`,
        }
        return typeof target === 'string' ? (
          <a key={i} style={style} href={target} target="_blank" rel="noopener noreferrer" aria-label={label || target} title={target} />
        ) : (
          <button key={i} style={style} onClick={() => followLink(target)} aria-label={label || 'Go to linked page'} />
        )
      })}
    </div>
  )
}

export function PdfPreview(props: PdfPreviewProps) {
  const { source, title, onClose } = props
  const [store] = useState(createPreviewSettings)
  const settings = useStore(store)
  const systemDark = useMediaQuery('(prefers-color-scheme: dark)')
  const dark = settings.appearance === 'dark' || (settings.appearance === 'system' && systemDark)
  const [cover, setCover] = useState<CoverImage>()
  const [backCover, setBackCover] = useState<CoverImage>()
  const style = useMemo(
    () => ({ ...readerStyle(settings, dark), links: settings.links, cover, backCover }),
    [settings, dark, cover, backCover],
  )
  const [showSettings, setShowSettings] = useState(() => !source.info.fixedLayout && window.matchMedia('(min-width: 800px)').matches)
  const [zoom, setZoom] = useState(false)
  const { layout, index, count, select, followLink, showCover, current, result } = usePdfExport(props, style)
  const { file, progress = 0, error } = result ?? {}
  const filename = (title.replace(/[\\/:*?"<>|]/g, '_').trim() || 'Book') + '.pdf'
  const status = file
    ? `${count} ${count === 1 ? 'page' : 'pages'} · ${(file.size / 1048576).toFixed(1)} MB`
    : progress === 1 ? 'Finishing PDF…' : `Preparing PDF · ${Math.floor(progress * 100)}%`

  return (
    <Dialog.Root open onOpenChange={(open) => !open && onClose()}>
      <Dialog.Portal>
        <Dialog.Overlay className="dialog-overlay" />
        <Dialog.Content
          className="dialog pdf-preview"
          data-settings={showSettings || undefined}
          data-floating
          aria-describedby={undefined}
          onKeyDown={(event) => {
            if ((event.target as Element).closest('input, select, .pdf-settings, [role="menu"]') || index < 0) return
            if (event.key === 'ArrowLeft') select(index - 1)
            if (event.key === 'ArrowRight') select(index + 1)
          }}
        >
          <header>
            <div>
              <Dialog.Title>PDF Preview</Dialog.Title>
              <p title={filename}>{filename}</p>
            </div>
            <PdfCoverMenu
              source={source}
              filename={filename}
              firstPage={result?.pages[0]?.layout}
              replacement={cover}
              backCover={backCover}
              onChange={(side, next) => {
                showCover(side, !next)
                setZoom(false)
                if (side === 'front') setCover(next)
                else setBackCover(next)
              }}
            />
            <button
              className="button pdf-settings-toggle"
              aria-expanded={showSettings}
              aria-label="PDF settings"
              title="PDF settings"
              onClick={() => setShowSettings(!showSettings)}
            >
              <SlidersHorizontal /> <span>Settings</span>
            </button>
            {file ? (
              <a className="button primary" href={file.url} download={filename}><Download /> Save PDF</a>
            ) : (
              <button className="button primary" disabled><Download /> Save PDF</button>
            )}
            <Dialog.Close className="icon-button" aria-label="Close PDF preview"><X /></Dialog.Close>
          </header>
          <div className="pdf-preview-body">
            <div className="pdf-preview-sheet" data-updating={!current || undefined} key={index}>
              {error ? <p role="alert">{error}</p> : layout ? (
                <PageImage layout={layout} zoom={zoom} toggleZoom={() => setZoom(!zoom)} followLink={followLink} />
              ) : <LoaderCircle className="spin" aria-label="Preparing page" />}
            </div>
            {showSettings && (
              <AppearancePanel
                dark={dark}
                settings={settings}
                fixedLayout={source.info.fixedLayout}
                links={settings.links}
                onLinksChange={settings.setLinks}
                onRestore={settings.restoreReaderSettings}
              />
            )}
          </div>
          {!error && (
            <footer>
              <div className="pdf-preview-navigation">
                <button className="icon-button" disabled={!current || index <= 0} onClick={() => select(index - 1)} aria-label="Previous PDF page">
                  <ChevronLeft />
                </button>
                <span>{index >= 0 && count ? `Page ${index + 1}` : 'Updating…'}</span>
                <button className="icon-button" disabled={index < 0 || index >= count - 1} onClick={() => select(index + 1)} aria-label="Next PDF page">
                  <ChevronRight />
                </button>
                <input
                  aria-label="PDF page"
                  type="range"
                  min={1}
                  max={Math.max(1, count)}
                  value={count && index >= 0 ? index + 1 : 1}
                  disabled={count < 2}
                  onChange={(event) => select(event.target.valueAsNumber - 1)}
                />
                <button className="icon-button" aria-label={zoom ? 'Fit page' : 'Zoom in'} onClick={() => setZoom(!zoom)}>
                  {zoom ? <ZoomOut /> : <ZoomIn />}
                </button>
              </div>
              <p role="status">{status}</p>
            </footer>
          )}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}

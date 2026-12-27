import { Download, Image as ImageIcon, RotateCcw, Trash2, Upload } from 'lucide-react'
import { DropdownMenu } from 'radix-ui'
import { useRef, useState } from 'react'
import { toast } from 'sonner'
import type { EpubBook } from '../epub/book'
import { download } from '../library/actions'
import { readCover, type CoverImage } from '../pdf/cover'
import type { PageLayout } from '../pdf/write'

interface PdfCoverMenuProps {
  source: EpubBook
  filename: string
  firstPage?: PageLayout
  replacement?: CoverImage
  backCover?: CoverImage
  onChange: (side: 'front' | 'back', cover?: CoverImage) => void
}

const extensions: Record<string, string> = {
  'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/gif': 'gif', 'image/svg+xml': 'svg',
}

export function PdfCoverMenu({ source, filename, firstPage, replacement, backCover, onChange }: PdfCoverMenuProps) {
  const input = useRef<HTMLInputElement>(null)
  const uploadSide = useRef<'front' | 'back'>('front')
  const [reading, setReading] = useState(false)
  const page = firstPage?.isCover ? firstPage : undefined
  const hasCover = !!(replacement || page || source.info.coverPath)

  async function saveCover() {
    try {
      const standalone = page && !page.words.length && page.images.length === 1 ? page.images[0].blob : undefined
      let blob = replacement?.blob ?? standalone ?? await source.coverBlob()
      if (!blob && page) {
        const { previewPage } = await import('../pdf/preview')
        const canvas = await previewPage(page, new AbortController().signal)
        blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'))
      }
      if (!blob) throw new Error('Missing cover')
      const extension = extensions[blob.type] ?? 'img'
      download(blob, `${filename.replace(/\.pdf$/i, '')} - Cover.${extension}`)
    } catch {
      toast.error('Could not download the cover.')
    }
  }

  function chooseCover(side: 'front' | 'back') {
    uploadSide.current = side
    input.current?.click()
  }

  async function replaceCover(side: 'front' | 'back', file: File) {
    setReading(true)
    try {
      const cover = await readCover(file)
      onChange(side, cover)
    } catch {
      toast.error('Choose a valid JPG, PNG or WebP image.')
    } finally {
      setReading(false)
    }
  }

  return (
    <>
      <input
        ref={input}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        aria-label="Upload cover"
        hidden
        onChange={(event) => {
          const file = event.currentTarget.files?.[0]
          event.currentTarget.value = ''
          if (file) void replaceCover(uploadSide.current, file)
        }}
      />
      <DropdownMenu.Root>
        <DropdownMenu.Trigger className="button pdf-cover-toggle" aria-label="Cover" title="Cover" disabled={reading}>
          <ImageIcon /> <span>Cover</span>
        </DropdownMenu.Trigger>
        <DropdownMenu.Portal>
          <DropdownMenu.Content className="menu" align="end" sideOffset={6} collisionPadding={8} data-floating>
            {hasCover && (
              <DropdownMenu.Item className="menu-item" onSelect={() => void saveCover()}>
                <Download /> Download Front Cover
              </DropdownMenu.Item>
            )}
            <DropdownMenu.Item className="menu-item" onSelect={() => chooseCover('front')}>
              <Upload /> {hasCover ? 'Replace Front Cover…' : 'Add Front Cover…'}
            </DropdownMenu.Item>
            {replacement && (
              <DropdownMenu.Item className="menu-item" onSelect={() => onChange('front')}>
                <RotateCcw /> Restore Original Front Cover
              </DropdownMenu.Item>
            )}
            <DropdownMenu.Separator className="menu-separator" />
            <DropdownMenu.Item className="menu-item" onSelect={() => chooseCover('back')}>
              <Upload /> {backCover ? 'Replace Back Cover…' : 'Add Back Cover…'}
            </DropdownMenu.Item>
            {backCover && (
              <DropdownMenu.Item className="menu-item danger" onSelect={() => onChange('back')}>
                <Trash2 /> Remove Back Cover
              </DropdownMenu.Item>
            )}
          </DropdownMenu.Content>
        </DropdownMenu.Portal>
      </DropdownMenu.Root>
    </>
  )
}

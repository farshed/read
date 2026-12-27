import type { PageLayout } from './write'

export const FRONT_COVER = { section: -1, page: 0 } as const
export const BACK_COVER = { section: -2, page: 0 } as const

export interface CoverImage {
  blob: Blob
  width: number
  height: number
}

export async function readCover(file: File): Promise<CoverImage> {
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) throw new Error('Unsupported cover format')
  const url = URL.createObjectURL(file)
  try {
    const image = new Image()
    image.src = url
    await image.decode()
    const { naturalWidth: width, naturalHeight: height } = image
    if (!width || !height) throw new Error('Invalid cover dimensions')
    if (file.type !== 'image/webp') return { blob: file, width, height }
    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    canvas.getContext('2d')!.drawImage(image, 0, 0)
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'))
    if (!blob) throw new Error('Could not convert cover')
    return { blob, width, height }
  } finally {
    URL.revokeObjectURL(url)
  }
}

export function coverPage(cover: CoverImage, size: { width: number; height: number }, section = 0): PageLayout {
  const scale = Math.min(size.width / cover.width, size.height / cover.height)
  const width = cover.width * scale
  const height = cover.height * scale
  return {
    section, isCover: true, width, height, background: '#ffffff', fills: [], words: [],
    images: [{ blob: cover.blob, left: 0, top: 0, width, height }],
  }
}

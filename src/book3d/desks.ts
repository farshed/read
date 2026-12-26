import type { DeskId } from './looks'

export interface DeskImages {
  color: HTMLImageElement
  normal: HTMLImageElement
  rough: HTMLImageElement
}

const ADDRESSES: Record<DeskId, Record<keyof DeskImages, URL>> = {
  walnut: {
    color: new URL('./desks/walnut-color.webp', import.meta.url),
    normal: new URL('./desks/walnut-normal.webp', import.meta.url),
    rough: new URL('./desks/walnut-rough.webp', import.meta.url),
  },
  oak: {
    color: new URL('./desks/oak-color.webp', import.meta.url),
    normal: new URL('./desks/oak-normal.webp', import.meta.url),
    rough: new URL('./desks/oak-rough.webp', import.meta.url),
  },
  felt: {
    color: new URL('./desks/felt-color.webp', import.meta.url),
    normal: new URL('./desks/felt-normal.webp', import.meta.url),
    rough: new URL('./desks/felt-rough.webp', import.meta.url),
  },
  leather: {
    color: new URL('./desks/leather-color.webp', import.meta.url),
    normal: new URL('./desks/leather-normal.webp', import.meta.url),
    rough: new URL('./desks/leather-rough.webp', import.meta.url),
  },
}

const loaded = new Map<DeskId, Promise<DeskImages>>()

async function loadImage(address: URL) {
  const image = new Image()
  image.src = address.href
  await image.decode()
  return image
}

export function loadDesk(desk: DeskId): Promise<DeskImages> {
  let images = loaded.get(desk)
  if (!images) {
    const { color, normal, rough } = ADDRESSES[desk]
    images = Promise.all([loadImage(color), loadImage(normal), loadImage(rough)]).then(([color, normal, rough]) => ({ color, normal, rough }))
    loaded.set(desk, images)
    images.catch(() => loaded.delete(desk))
  }
  return images
}

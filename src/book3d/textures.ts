import type { DeskId } from './looks'

function randomSource(seed: number) {
  let state = seed
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0
    return state / 4294967296
  }
}

function makeCanvas(width: number, height: number, draw: (context: CanvasRenderingContext2D) => void) {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  draw(canvas.getContext('2d')!)
  return canvas
}

function speckle(context: CanvasRenderingContext2D, strength: number, random: () => number) {
  const { width, height } = context.canvas
  const image = context.getImageData(0, 0, width, height)
  for (let index = 0; index < image.data.length; index += 4) {
    const shade = (random() - 0.5) * strength
    image.data[index] += shade
    image.data[index + 1] += shade
    image.data[index + 2] += shade
  }
  context.putImageData(image, 0, 0)
}

function wood(base: string, grain: string, seed: number) {
  return makeCanvas(1024, 1024, (context) => {
    const random = randomSource(seed)
    context.fillStyle = base
    context.fillRect(0, 0, 1024, 1024)
    for (let plank = 0; plank < 4; plank++) {
      const top = plank * 256
      context.save()
      context.beginPath()
      context.rect(0, top, 1024, 256)
      context.clip()
      context.fillStyle = `rgb(${random() > 0.5 ? '255 220 180' : '0 0 0'} / ${random() * 0.07})`
      context.fillRect(0, top, 1024, 256)
      const phase = random() * 9
      const bend = 8 + random() * 16
      for (let line = -20; line < 90; line++) {
        const y = top + line * 3.4 + random() * 3
        context.strokeStyle = grain
        context.globalAlpha = 0.05 + random() * 0.2
        context.lineWidth = 0.6 + random() * 2
        context.beginPath()
        for (let x = 0; x <= 1024; x += 32) {
          const wave = Math.sin((x / 1024) * Math.PI * 2 + phase) * bend + Math.sin((x / 1024) * Math.PI * 6 + line * 0.07) * 3
          if (x === 0) context.moveTo(x, y + wave)
          else context.lineTo(x, y + wave)
        }
        context.stroke()
      }
      context.globalAlpha = 0.5
      context.fillStyle = '#000'
      context.fillRect(0, top, 1024, 1.5)
      context.restore()
    }
    speckle(context, 9, random)
  })
}

function fabric(base: string, strength: number, seed: number, blotches: number) {
  return makeCanvas(512, 512, (context) => {
    const random = randomSource(seed)
    context.fillStyle = base
    context.fillRect(0, 0, 512, 512)
    for (let index = 0; index < blotches; index++) {
      const radius = 2 + random() * 5
      context.fillStyle = `rgb(${random() > 0.5 ? '255 255 255' : '0 0 0'} / 0.05)`
      context.beginPath()
      context.ellipse(random() * 512, random() * 512, radius, radius * 0.7, random() * 3, 0, 7)
      context.fill()
    }
    speckle(context, strength, random)
  })
}

export function deskTexture(desk: DeskId): HTMLCanvasElement {
  if (desk === 'walnut') return wood('#4b2f20', '#1d0f08', 7)
  if (desk === 'oak') return wood('#a8773f', '#5c3a17', 21)
  if (desk === 'felt') return fabric('#22543d', 34, 3, 0)
  return fabric('#5a2620', 14, 5, 5200)
}

export function pageEdgeTexture(): HTMLCanvasElement {
  return makeCanvas(64, 128, (context) => {
    const random = randomSource(11)
    context.fillStyle = '#efe6d3'
    context.fillRect(0, 0, 64, 128)
    for (let y = 0; y < 128; y += 2) {
      context.fillStyle = `rgb(70 50 25 / ${0.1 + random() * 0.3})`
      context.fillRect(0, y, 64, 1)
    }
  })
}

export function endpaperTexture(tint: string, width: number, height: number): HTMLCanvasElement {
  return makeCanvas(Math.round(width), Math.round(height), (context) => {
    context.fillStyle = '#eee3cc'
    context.fillRect(0, 0, width, height)
    context.fillStyle = tint
    context.globalAlpha = 0.8
    context.fillRect(0, 0, width, height)
    context.globalAlpha = 0.2
    context.strokeStyle = '#fff3d8'
    context.lineWidth = 1.5
    const size = 44
    for (let row = -1; row * size * 0.5 < height + size; row++) {
      for (let column = -1; column * size < width + size; column++) {
        const x = column * size + (row % 2 ? size / 2 : 0)
        const y = row * size * 0.5
        for (const radius of [22, 15, 8]) {
          context.beginPath()
          context.arc(x, y, radius, Math.PI, 0)
          context.stroke()
        }
      }
    }
  })
}

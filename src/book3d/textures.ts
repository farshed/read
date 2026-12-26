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

export function pageEdgeTexture(): HTMLCanvasElement {
  return makeCanvas(256, 256, (context) => {
    const random = randomSource(11)
    context.fillStyle = '#efe6d3'
    context.fillRect(0, 0, 256, 256)
    for (let y = 0; y < 256; y += 2) {
      context.fillStyle = `rgb(70 50 25 / ${0.06 + random() ** 2 * 0.42})`
      context.fillRect(0, y, 256, 1)
      const start = random() * 256
      context.fillStyle = `rgb(60 40 20 / ${random() * 0.25})`
      context.fillRect(start, y, 20 + random() * 120, 1)
    }
  })
}

export function clothTexture(): HTMLCanvasElement {
  return makeCanvas(128, 128, (context) => {
    const random = randomSource(5)
    context.fillStyle = '#8c8c8c'
    context.fillRect(0, 0, 128, 128)
    for (let row = 0; row < 16; row++) {
      for (let column = 0; column < 16; column++) {
        const across = (row + column) % 2 === 0
        const shade = 205 + random() * 50
        const x = column * 8
        const y = row * 8
        const thread = across ? context.createLinearGradient(0, y, 0, y + 8) : context.createLinearGradient(x, 0, x + 8, 0)
        thread.addColorStop(0, 'rgb(140 140 140)')
        thread.addColorStop(0.5, `rgb(${shade} ${shade} ${shade})`)
        thread.addColorStop(1, 'rgb(140 140 140)')
        context.fillStyle = thread
        context.fillRect(across ? x - 0.5 : x + 0.5, across ? y + 0.5 : y - 0.5, across ? 9 : 7, across ? 7 : 9)
      }
    }
  })
}

export function paperTexture(): HTMLCanvasElement {
  return makeCanvas(256, 256, (context) => {
    const random = randomSource(17)
    context.fillStyle = '#808080'
    context.fillRect(0, 0, 256, 256)
    for (let fiber = 0; fiber < 5200; fiber++) {
      const x = random() * 256
      const y = random() * 256
      const angle = random() * Math.PI * 2
      const length = 2 + random() * 7
      context.strokeStyle = `rgb(${random() > 0.5 ? '255 255 255' : '0 0 0'} / ${0.05 + random() * 0.12})`
      context.lineWidth = 0.5 + random()
      context.beginPath()
      context.moveTo(x, y)
      context.lineTo(x + Math.cos(angle) * length, y + Math.sin(angle) * length)
      context.stroke()
    }
  })
}

export const SHADOW_MARGIN = 0.4

export function contactShadowTexture(width: number, height: number): HTMLCanvasElement {
  const scale = 256
  const fullWidth = (width + SHADOW_MARGIN * 2) * scale
  const fullHeight = (height + SHADOW_MARGIN * 2) * scale
  return makeCanvas(Math.round(fullWidth), Math.round(fullHeight), (context) => {
    context.fillStyle = '#000'
    context.shadowOffsetX = fullWidth * 2
    for (const [blur, strength, inset] of [
      [0.3, 0.4, 0.02],
      [0.1, 0.45, 0.01],
      [0.03, 0.6, 0],
    ]) {
      context.shadowBlur = blur * scale
      context.shadowColor = `rgb(0 0 0 / ${strength})`
      const edge = (SHADOW_MARGIN + inset) * scale
      context.fillRect(edge - fullWidth * 2, edge, fullWidth - edge * 2, fullHeight - edge * 2)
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

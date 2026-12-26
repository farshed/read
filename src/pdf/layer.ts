type Matrix = number[]

export interface PdfTextItem {
  str: string
  transform: Matrix
  width: number
  fontName: string
  hasEOL: boolean
}

export interface PdfTextStyle {
  ascent: number
  fontFamily: string
}

export interface PdfLink {
  href: string
  rect: { left: number; top: number; width: number; height: number }
}

export type MeasureText = (text: string, fontFamily: string, fontSize: number) => number

const PARAGRAPH_GAP = 1.9
const SIZE_CHANGE = 1.2

export function multiply(a: Matrix, b: Matrix): Matrix {
  return [
    a[0] * b[0] + a[2] * b[1],
    a[1] * b[0] + a[3] * b[1],
    a[0] * b[2] + a[2] * b[3],
    a[1] * b[2] + a[3] * b[3],
    a[0] * b[4] + a[2] * b[5] + a[4],
    a[1] * b[4] + a[3] * b[5] + a[5],
  ]
}

function escapeHtml(text: string) {
  return text.replace(/[&<>"]/g, (character) => `&#${character.charCodeAt(0)};`)
}

const round = (value: number) => Math.round(value * 100) / 100

export function textLayerHtml(
  items: PdfTextItem[],
  styles: Record<string, PdfTextStyle>,
  viewport: { transform: Matrix; scale: number },
  measure: MeasureText,
): string {
  const blocks: string[] = []
  let spans: string[] = []
  let last: { baseline: number; size: number } | null = null
  let open: { html: string; text: string } | null = null

  const closeSpan = () => {
    if (open) spans.push(`${open.html}${escapeHtml(open.text)}</span>`)
    open = null
  }
  const closeBlock = () => {
    closeSpan()
    if (spans.length) blocks.push(`<div>${spans.join('')}</div>`)
    spans = []
  }

  for (const item of items) {
    if (!item.str.trim()) {
      const pending = open as { text: string } | null
      if (pending && !pending.text.endsWith(' ')) pending.text += ' '
      continue
    }
    const style = styles[item.fontName]
    const matrix = multiply(viewport.transform, item.transform)
    const size = Math.hypot(matrix[2], matrix[3])
    if (!size) continue
    const angle = Math.atan2(matrix[1], matrix[0])
    const ascent = size * (style?.ascent || 0.8)
    const baseline = matrix[5]
    if (last) {
      const farApart = Math.abs(baseline - last.baseline) > PARAGRAPH_GAP * Math.max(size, last.size)
      const resized = Math.max(size / last.size, last.size / size) > SIZE_CHANGE && Math.abs(baseline - last.baseline) > size * 0.6
      if (farApart || resized) closeBlock()
    }
    closeSpan()
    last = { baseline, size }

    const family = style?.fontFamily || 'sans-serif'
    const natural = measure(item.str, family, size)
    const stretch = natural > 0 && item.width > 0 ? (item.width * viewport.scale) / natural : 1
    const css = [
      `left:${round(matrix[4] + ascent * Math.sin(angle))}px`,
      `top:${round(matrix[5] - ascent * Math.cos(angle))}px`,
      `font:${round(size)}px/1 ${family}`,
      `transform:rotate(${round((angle * 180) / Math.PI)}deg) scaleX(${Math.round(stretch * 1e4) / 1e4})`,
    ].join(';')
    open = { html: `<span style="${escapeHtml(css)}">`, text: item.hasEOL ? `${item.str} ` : item.str }
  }
  closeBlock()
  return blocks.join('')
}

export function pdfPageHtml(page: {
  width: number
  height: number
  image: string
  layer: string
  links: PdfLink[]
}): string {
  const links = page.links.map(({ href, rect }) => {
    const style = `left:${round(rect.left)}px;top:${round(rect.top)}px;width:${round(rect.width)}px;height:${round(rect.height)}px`
    return `<a href="${escapeHtml(href)}" style="${style}"></a>`
  })
  return `<!doctype html><html><head>
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src blob:; style-src 'unsafe-inline'">
<meta name="viewport" content="width=${page.width},height=${page.height}">
<style>
body{margin:0;position:relative;width:${page.width}px;height:${page.height}px;overflow:hidden}
img{position:absolute;inset:0;width:100%;height:100%}
.text{position:absolute;inset:0;mix-blend-mode:multiply}
.text span{position:absolute;white-space:pre;color:transparent;transform-origin:0 0;cursor:text}
a{position:absolute}
</style></head><body>${page.image ? `<img data-page-image src="${page.image}" alt="">` : ''}<div class="text">${page.layer}</div>${links.join('')}</body></html>`
}

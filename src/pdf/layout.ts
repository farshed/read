import type { Leaf, LeafStore } from '../book3d/leaves'
import { SectionPainter, serializeForSvg } from '../book3d/raster'
import type { SectionFrame } from '../engine/frame'
import { wordLines } from './breaks'
import type { PdfTarget } from './links'
import { EM } from './systemFont'
import type { PageLayout, PdfTextStyle, PdfWord } from './write'

const localUrl = /url\(\s*["']?((?:blob:|data:)[^"')]+)["']?\s*\)/i
const family = (name: string) => name.trim().replace(/^['"]|['"]$/g, '').toLowerCase()
const fontWeight = (value: string) => value === 'bold' ? 700 : parseInt(value) || 400

function fontFaces(doc: Document) {
  const faces: { family: string; weight: number; italic: boolean; url: string }[] = []
  function read(rules: CSSRuleList) {
    for (const rule of rules) {
      if ('cssRules' in rule) read((rule as CSSGroupingRule).cssRules)
      if (rule.type !== CSSRule.FONT_FACE_RULE) continue
      const { style } = rule as CSSFontFaceRule
      const url = style.getPropertyValue('src').match(localUrl)?.[1]
      if (!url) continue
      faces.push({
        family: family(style.getPropertyValue('font-family')),
        weight: fontWeight(style.getPropertyValue('font-weight')),
        italic: /italic|oblique/.test(style.getPropertyValue('font-style')),
        url,
      })
    }
  }
  for (const sheet of doc.styleSheets) read(sheet.cssRules)
  return faces
}

function textStyles(doc: Document, scale: number) {
  const faces = fontFaces(doc)
  const canvas = doc.createElement('canvas').getContext('2d')!
  const cache = new Map<string, { url?: string; middle: number; slant: boolean; bold: boolean }>()
  return (style: CSSStyleDeclaration) => {
    const size = parseFloat(style.fontSize) * scale
    const weight = fontWeight(style.fontWeight)
    const italic = /italic|oblique/.test(style.fontStyle)
    const prefix = `${italic ? 'italic' : 'normal'} ${weight} ${EM}px`
    const css = `${prefix} ${style.fontFamily}`
    let metrics = cache.get(css)
    if (!metrics) {
      const sample = 'MwiQgf09'
      canvas.font = css
      const measured = canvas.measureText(sample)
      const middle = (measured.fontBoundingBoxAscent - measured.fontBoundingBoxDescent) / (2 * EM)
      const families = style.fontFamily.split(',').map(family)
      const candidates = faces.filter((face) => families.includes(face.family))
      const score = (face: typeof faces[number]) =>
        families.indexOf(face.family) * 2000 + Number(italic !== face.italic) * 1000 + Math.abs(weight - face.weight)
      const match = candidates.sort((a, b) => score(a) - score(b))[0]
      if (match) canvas.font = `${prefix} "${match.family}"`
      const url = match && (families[0] === match.family || canvas.measureText(sample).width === measured.width) ? match.url : undefined
      metrics = {
        url, middle: Number.isFinite(middle) ? middle : 0.32,
        slant: !!url && italic && !match.italic,
        bold: !!url && weight >= 600 && match.weight < 600,
      }
      cache.set(css, metrics)
    }
    const format: PdfTextStyle = {
      css, size, url: metrics.url,
      color: style.color,
      spacing: (parseFloat(style.letterSpacing) || 0) * scale,
      stroke: Math.max((parseFloat(style.webkitTextStrokeWidth) || 0) * scale, metrics.bold ? size * 0.025 : 0),
      slant: metrics.slant,
      underline: style.textDecorationLine.includes('underline'),
    }
    function hyphenatedWidth(text: string, width: number) {
      canvas.font = css
      const measured = canvas.measureText(text).width * size / EM + format.spacing * [...text].length
      const dash = canvas.measureText('-').width * size / EM + format.spacing
      return width - measured < dash / 2 ? width + dash : width
    }
    return { format, middle: metrics.middle * size, hyphenatedWidth }
  }
}

function pageWords(store: LeafStore, leaf: Leaf, frame: SectionFrame, styles: ReturnType<typeof textStyles>, markers: Map<Element, string>) {
  const words: PdfWord[] = []
  const { start, end } = store.range(leaf)
  const { nodes, starts } = frame.index

  for (let i = frame.index.locate(start).index; i < nodes.length && starts[i] < end; i++) {
    const offset = Math.max(start, starts[i])
    const text = nodes[i].data.slice(offset - starts[i], end - starts[i])
    const parent = nodes[i].parentElement
    if (!parent || !text.trim() || parent.closest('svg')) continue
    const computed = frame.document.defaultView!.getComputedStyle(parent)
    if (computed.visibility !== 'visible' || computed.opacity === '0') continue
    const { format, middle, hyphenatedWidth } = styles(computed)
    if (!(format.size > 0)) continue
    const transform = computed.textTransform
    const item = parent.closest('li')
    const hyphens = computed.wordBreak === 'break-all' ? 'none' : computed.hyphens || computed.getPropertyValue('-webkit-hyphens')
    for (const match of text.matchAll(/\S+/gu)) {
      const position = offset + match.index
      const localEnd = position - starts[i] + match[0].length
      const next = nodes[i].data.charAt(localEnd)
      const lines = wordLines(match[0], next.trim(), hyphens, (from, to) =>
        store.rects(leaf, { start: position + from, end: position + to }),
      )
      for (const { text: value, box, hyphen } of lines) {
        const shown = transform === 'uppercase' ? value.toUpperCase() : transform === 'lowercase' ? value.toLowerCase() : value
        const baseline = box.top + box.height / 2 + middle
        const marker = item && markers.get(item)
        if (item && marker) {
          const width = format.size * (0.3 + marker.length * 0.35)
          const left = computed.direction === 'rtl' ? box.left + box.width + format.size * 0.3 : box.left - width - format.size * 0.3
          words.push({ text: marker, left, baseline, width, style: format })
          markers.delete(item)
        }
        const width = hyphen ? hyphenatedWidth(shown.slice(0, -1), box.width) : box.width
        words.push({ text: shown, left: box.left, baseline, width, style: format })
      }
    }
  }
  return words
}

async function asPicture(blob: Blob) {
  if (blob.type === 'image/jpeg' || blob.type === 'image/png') return blob
  const url = URL.createObjectURL(blob)
  try {
    const image = new Image()
    image.src = url
    await image.decode()
    const canvas = document.createElement('canvas')
    const scale = Math.min(2, 2400 / Math.max(image.naturalWidth, image.naturalHeight))
    canvas.width = Math.max(1, Math.round(image.naturalWidth * scale))
    canvas.height = Math.max(1, Math.round(image.naturalHeight * scale))
    canvas.getContext('2d')!.drawImage(image, 0, 0, canvas.width, canvas.height)
    return await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'))
  } finally {
    URL.revokeObjectURL(url)
  }
}

export class Pictures {
  private readonly cache = new Map<string, Promise<Blob | null>>()

  load(url: string) {
    if (!/^(blob:|data:)/i.test(url)) return Promise.resolve(null)
    let pending = this.cache.get(url)
    if (!pending) {
      pending = fetch(url).then((response) => response.blob()).then(asPicture).catch(() => null)
      this.cache.set(url, pending)
    }
    return pending
  }

  async svg(element: SVGSVGElement) {
    const root = element.cloneNode(true) as SVGSVGElement
    const bounds = element.getBoundingClientRect()
    root.setAttribute('width', String(bounds.width))
    root.setAttribute('height', String(bounds.height))
    const markup = await new SectionPainter().inlineResources(serializeForSvg(root))
    return asPicture(new Blob([markup], { type: 'image/svg+xml' })).catch(() => null)
  }
}

export async function sectionLayout(
  store: LeafStore, section: number, pictures: Pictures, background: string, targets: WeakMap<Element, PdfTarget>,
) {
  const { frame, scale, pages, width, left, top, rtl } = await store.open(section)
  const styles = textStyles(frame.document, scale)
  const markers = new Map<Element, string>()
  const counters = new Map<Element, number>()
  type PageParts = Required<Pick<PageLayout, 'images' | 'fills' | 'links' | 'anchors'>>
  const parts = Array.from({ length: pages }, (): PageParts => ({ images: [], fills: [], links: [], anchors: [] }))
  const pageAt = (x: number) => Math.floor((rtl ? width - x : x) / width)
  for (const element of frame.body.querySelectorAll<HTMLElement | SVGSVGElement>('*')) {
    if (element.parentElement?.closest('svg')) continue
    const css = frame.document.defaultView!.getComputedStyle(element)
    if (css.visibility !== 'visible' || css.opacity === '0' || css.display === 'none') continue
    const id = element.id || (element.localName === 'a' && element.getAttribute('name'))
    if (id) {
      const rect = element.getClientRects()[0] ?? frame.rectAt(frame.index.offsetOfElement(element))
      if (rect) parts[pageAt(rect.left + rect.width / 2)]?.anchors.push({ id, top: top + rect.top * scale })
    }
    if (css.display === 'list-item' && element.parentElement) {
      const list = element.parentElement
      const reversed = list.hasAttribute('reversed')
      const first = Number(list.getAttribute('start') ?? (reversed ? list.childElementCount : 1))
      const value = Number(element.getAttribute('value') ?? counters.get(list) ?? first)
      counters.set(list, value + (reversed ? -1 : 1))
      const symbol: Record<string, string> = { disc: '•', circle: '◦', square: '▪', decimal: `${value}.` }
      if (symbol[css.listStyleType]) markers.set(element, symbol[css.listStyleType])
    }
    const img = element.localName === 'img' ? element as HTMLImageElement : null
    const url = img?.src || css.backgroundImage.match(localUrl)?.[1]
    const svg = element.localName === 'svg'
    const fill = css.backgroundColor
    const solid = fill !== 'rgba(0, 0, 0, 0)' && fill !== 'transparent'
    const target = targets.get(element)
    if (!target && !url && !svg && !solid && element.localName !== 'hr') continue
    for (const rect of element.getClientRects()) {
      if (!rect.width || !rect.height) continue
      const center = rect.left + rect.width / 2
      const page = pageAt(center)
      const part = parts[page]
      if (!part) continue
      const box = {
        left: left + (rect.left - (rtl ? -page : page) * width) * scale,
        top: top + rect.top * scale, width: rect.width * scale, height: rect.height * scale,
      }
      if (target) part.links.push({ ...box, target, label: element.textContent?.trim() })
      if (solid) part.fills.push({ ...box, color: fill })
      if (element.localName === 'hr') part.fills.push({ ...box, color: css.borderTopColor })
      const blob = svg ? await pictures.svg(element as SVGSVGElement) : url && await pictures.load(url)
      if (!blob) continue
      if (img?.naturalWidth && css.objectFit === 'contain') {
        const factor = Math.min(box.width / img.naturalWidth, box.height / img.naturalHeight)
        box.left += (box.width - img.naturalWidth * factor) / 2
        box.top += (box.height - img.naturalHeight * factor) / 2
        box.width = img.naturalWidth * factor
        box.height = img.naturalHeight * factor
      }
      part.images.push({ ...box, blob })
    }
  }
  return (leaf: Leaf): PageLayout => ({
    ...store.size, section, background, ...parts[leaf.page], words: pageWords(store, leaf, frame, styles, markers),
  })
}

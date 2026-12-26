const SKIPPED = new Set(['script', 'style', 'noscript', 'template', 'title'])
const BLOCKS = new Set([
  'address', 'article', 'aside', 'blockquote', 'body', 'dd', 'div', 'dl', 'dt', 'figcaption', 'figure', 'footer', 'h1',
  'h2', 'h3', 'h4', 'h5', 'h6', 'header', 'hr', 'li', 'main', 'nav', 'ol', 'p', 'pre', 'section', 'table', 'td', 'th',
  'tr', 'ul', 'caption',
])

export interface TextSpan {
  start: number
  end: number
}

function blockOf(node: Node): Element | null {
  let element = node.parentElement
  while (element && !BLOCKS.has(element.localName)) element = element.parentElement
  return element
}

export class TextIndex {
  readonly nodes: Text[] = []
  readonly starts: number[] = []
  readonly length: number
  readonly text: string
  private readonly positions = new Map<Node, number>()

  constructor(readonly root: Element) {
    const walker = root.ownerDocument.createTreeWalker(root, 4)
    let length = 0
    const parts: string[] = []
    while (walker.nextNode()) {
      const node = walker.currentNode as Text
      if (SKIPPED.has(node.parentElement?.localName ?? '')) continue
      this.positions.set(node, this.nodes.length)
      this.nodes.push(node)
      this.starts.push(length)
      parts.push(node.data)
      length += node.length
    }
    this.length = length
    this.text = parts.join('')
  }

  locate(offset: number): { index: number; local: number } {
    let low = 0
    let high = this.nodes.length - 1
    while (low < high) {
      const middle = (low + high + 1) >> 1
      if (this.starts[middle] <= offset) low = middle
      else high = middle - 1
    }
    const local = Math.max(0, Math.min(offset - (this.starts[low] ?? 0), this.nodes[low]?.length ?? 0))
    return { index: low, local }
  }

  range(start: number, end: number): Range | null {
    if (!this.nodes.length || end <= start) return null
    const from = this.locate(start)
    const to = this.locate(end)
    if (to.local === 0 && to.index > 0) {
      to.index--
      to.local = this.nodes[to.index].length
    }
    const range = this.root.ownerDocument.createRange()
    range.setStart(this.nodes[from.index], from.local)
    range.setEnd(this.nodes[to.index], to.local)
    return range
  }

  offsetOf(node: Node, nodeOffset: number): number {
    const position = this.positions.get(node)
    if (position !== undefined) return this.starts[position] + nodeOffset
    const point = this.root.ownerDocument.createRange()
    point.setStart(node, nodeOffset)
    point.collapse(true)
    let low = 0
    let high = this.nodes.length
    while (low < high) {
      const middle = (low + high) >> 1
      if (point.comparePoint(this.nodes[middle], 0) >= 0) high = middle
      else low = middle + 1
    }
    return low < this.nodes.length ? this.starts[low] : this.length
  }

  offsetOfElement(element: Element): number {
    const parent = element.parentNode
    if (!parent || element === this.root) return 0
    return this.offsetOf(parent, Array.prototype.indexOf.call(parent.childNodes, element))
  }

  blocks(): TextSpan[] {
    const spans: TextSpan[] = []
    let current: Element | null = null
    this.nodes.forEach((node, index) => {
      const block = blockOf(node)
      const end = this.starts[index] + node.length
      if (spans.length && block === current) spans[spans.length - 1].end = end
      else spans.push({ start: this.starts[index], end })
      current = block
    })
    return spans.filter((span) => /\S/.test(this.text.slice(span.start, span.end)))
  }
}

export interface SectionText {
  text: string
  blocks: TextSpan[]
  ids: Map<string, number>
}

export function readSectionText(doc: Document): SectionText {
  const index = new TextIndex(doc.body)
  const ids = new Map<string, number>()
  for (const element of doc.body.querySelectorAll('[id], a[name]')) {
    const id = element.id || element.getAttribute('name')
    if (id && !ids.has(id)) ids.set(id, index.offsetOfElement(element))
  }
  return { text: index.text, blocks: index.blocks(), ids }
}

export function findElement(doc: Document, id: string): Element | null {
  if (!id) return null
  return doc.getElementById(id) ?? doc.querySelector(`a[name="${CSS.escape(id)}"]`)
}

export function splitSentences(text: string, blocks: TextSpan[], language?: string): TextSpan[] {
  let segmenter: Intl.Segmenter
  try {
    segmenter = new Intl.Segmenter(language, { granularity: 'sentence' })
  } catch {
    segmenter = new Intl.Segmenter(undefined, { granularity: 'sentence' })
  }
  const sentences: TextSpan[] = []
  for (const block of blocks) {
    for (const { segment, index } of segmenter.segment(text.slice(block.start, block.end))) {
      const lead = segment.length - segment.trimStart().length
      const trimmed = segment.trim()
      if (!/[\p{L}\p{N}]/u.test(trimmed)) continue
      const start = block.start + index + lead
      sentences.push({ start, end: start + trimmed.length })
    }
  }
  return sentences
}

export interface TextMatch extends TextSpan {
  before: string
  match: string
  after: string
}

export function searchText(text: string, blocks: TextSpan[], query: string, limit: number): TextMatch[] {
  const words = query.trim().split(/\s+/).filter(Boolean)
  if (!words.length) return []
  const escaped = words.map((word) =>
    word.replace(/[\\^$.*+?()[\]{}|/]/g, '\\$&').replace(/['‘’]/g, "['‘’]").replace(/["“”]/g, '["“”]'),
  )
  const pattern = new RegExp(escaped.join('\\s+'), 'giu')
  const results: TextMatch[] = []
  let block = 0
  for (const found of text.matchAll(pattern)) {
    if (results.length >= limit) break
    const start = found.index
    const end = start + found[0].length
    while (block < blocks.length - 1 && blocks[block].end <= start) block++
    const span = blocks[block] ?? { start: 0, end: text.length }
    const from = Math.max(span.start, start - 50)
    const to = Math.max(end, Math.min(span.end, end + 90))
    results.push({
      start,
      end,
      before: (from > span.start ? '…' : '') + text.slice(from, start).replace(/\s+/g, ' ').trimStart(),
      match: found[0].replace(/\s+/g, ' '),
      after: text.slice(end, to).replace(/\s+/g, ' ') + (to < span.end ? '…' : ''),
    })
  }
  return results
}

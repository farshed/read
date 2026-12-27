const forced = new Set(['page', 'always', 'left', 'right', 'recto', 'verso'])
const properties = ['break-before', 'break-after', 'break-inside'] as const

function printBreaks(doc: Document) {
  const rules: string[] = []
  function collect(list: CSSRuleList, print: boolean) {
    for (const rule of list) {
      if (print && 'selectorText' in rule && 'style' in rule) {
        const { style, selectorText } = rule as CSSStyleRule
        const breaks = properties.flatMap((property) => {
          const value = style.getPropertyValue(property) || style.getPropertyValue('page-' + property)
          if (!value) return []
          const priority = style.getPropertyPriority(property) || style.getPropertyPriority('page-' + property)
          return [`${property}:${value === 'always' ? 'page' : value}${priority ? '!important' : ''}`]
        })
        if (breaks.length) rules.push(`${selectorText}{${breaks.join(';')}}`)
      }
      if ('cssRules' in rule) {
        const media = 'media' in rule && (rule as CSSMediaRule).media.mediaText
        collect((rule as CSSGroupingRule).cssRules, print || (!!media && /(?:^|,)\s*print\s*(?:,|$)/i.test(media)))
      }
    }
  }
  for (const sheet of doc.styleSheets) collect(sheet.cssRules, sheet.media?.mediaText === 'print')
  if (rules.length) {
    const style = doc.createElement('style')
    style.textContent = rules.join('\n')
    doc.head.append(style)
  }
}

export function preparePageBreaks(doc: Document) {
  printBreaks(doc)
  const changes: [HTMLElement, string, string][] = []
  for (const element of doc.body.querySelectorAll<HTMLElement>('*')) {
    if (!element.style || element.closest('svg, math')) continue
    const computed = doc.defaultView!.getComputedStyle(element)
    if (computed.display === 'none' || computed.display === 'contents' || computed.display.startsWith('inline')) continue
    for (const property of properties) {
      const value = computed.getPropertyValue(property)
      if (forced.has(value)) {
        changes.push([element, property, 'column'])
      } else if (value === 'avoid-page') {
        changes.push([element, property, 'avoid-column'])
      }
    }
  }
  for (const [element, property, value] of changes) element.style.setProperty(property, value, 'important')
}

type Box = Pick<DOMRect, 'left' | 'top' | 'width' | 'height'>

const graphemes = new Intl.Segmenter(undefined, { granularity: 'grapheme' })
const letter = /[\p{Script=Latin}\p{Script=Greek}\p{Script=Cyrillic}]/u

function sameLine(a: Box, b: Box) {
  return Math.abs(a.top + a.height / 2 - b.top - b.height / 2) < Math.max(a.height, b.height) / 2
}

function joinBoxes(boxes: Box[]): Box {
  const first = boxes[0]
  if (boxes.length === 1) return first
  const left = Math.min(...boxes.map((box) => box.left))
  const right = Math.max(...boxes.map((box) => box.left + box.width))
  return { left, width: right - left, top: first.top, height: first.height }
}

export function wordLines(
  value: string,
  following: string,
  hyphens: string,
  rects: (start: number, end: number) => Box[],
) {
  const boxes = rects(0, value.length)
  if (!boxes.length) return []
  const lines: { start: number; box: Box }[] = []
  if (boxes.every((box) => sameLine(boxes[0], box))) {
    lines.push({ start: 0, box: joinBoxes(boxes) })
  } else {
    for (const { index, segment } of graphemes.segment(value)) {
      const box = rects(index, index + segment.length)[0]
      if (!box) continue
      const last = lines.at(-1)
      if (!last || !sameLine(last.box, box)) lines.push({ start: index, box })
    }
    for (const line of lines) {
      const fragments = boxes.filter((box) => sameLine(line.box, box))
      if (fragments.length) line.box = joinBoxes(fragments)
    }
  }
  return lines.flatMap(({ start, box }, i) => {
    const end = lines[i + 1]?.start ?? value.length
    const part = value.slice(start, end)
    const text = part.replaceAll('\u00ad', '')
    if (!text) return []
    const next = end < value.length ? value.slice(end) : following
    const soft = part.endsWith('\u00ad') || next.startsWith('\u00ad')
    const auto = hyphens === 'auto' && letter.test(text.at(-1)!) && letter.test(next.charAt(0))
    const hyphen = !!next && hyphens !== 'none' && (soft || auto) && !/[-\u2010\u2011]$/.test(text)
    return [{ text: hyphen ? text + '-' : text, box, hyphen }]
  })
}

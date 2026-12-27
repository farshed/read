import type { LinkTarget } from '../books/source'
import type { EpubBook } from '../epub/book'

export type PdfTarget = string | LinkTarget

export function linkTarget(source: EpubBook, section: number, href: string): PdfTarget | null {
  const value = href.trim()
  if (!value) return null
  if (value.startsWith('//')) return linkTarget(source, section, 'https:' + value)
  if (!/^[a-z][a-z0-9+.-]*:/i.test(value)) return source.resolveLink(section, value)
  try {
    const url = new URL(value)
    return ['http:', 'https:', 'mailto:', 'tel:'].includes(url.protocol) ? url.href : null
  } catch {
    return null
  }
}

export function prepareLinks(
  body: HTMLElement, source: EpubBook, section: number, color: string | null, targets: WeakMap<Element, PdfTarget>,
) {
  for (const anchor of body.querySelectorAll<HTMLAnchorElement>('a[href]')) {
    const target = color && linkTarget(source, section, anchor.getAttribute('href')!)
    if (target) targets.set(anchor, target)
    for (const element of [anchor, ...anchor.querySelectorAll<HTMLElement>('*')]) {
      if (!element.style) continue
      element.style.setProperty('color', target ? color : 'inherit', 'important')
      element.style.setProperty('text-decoration', target ? 'underline' : 'none', 'important')
      if (!target) {
        element.style.setProperty('background-color', 'transparent', 'important')
        element.style.setProperty('border-bottom', 'none', 'important')
      }
    }
  }
}

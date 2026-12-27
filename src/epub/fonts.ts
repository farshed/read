import { CANELA_STACK, withCanelaFallback } from '../fonts/canela'

function updateFont(style: CSSStyleDeclaration) {
  const family = style.getPropertyValue('font-family')
  if (!family) return false
  const fallback = withCanelaFallback(family)
  if (fallback === family) return false
  style.setProperty('font-family', fallback, style.getPropertyPriority('font-family'))
  return true
}

function updateRules(rules: CSSRuleList) {
  let changed = false
  for (const rule of rules) {
    if ('selectorText' in rule && updateFont((rule as CSSStyleRule).style)) changed = true
    if ('cssRules' in rule && updateRules((rule as CSSGroupingRule).cssRules)) changed = true
  }
  return changed
}

export function applyEpubFonts(doc: Document, faces: string) {
  for (const element of doc.querySelectorAll('style')) {
    const rules = element.sheet?.cssRules
    if (rules && updateRules(rules)) element.textContent = Array.from(rules, (rule) => rule.cssText).join('\n')
  }
  for (const element of doc.querySelectorAll<HTMLElement>('[style]')) {
    if (element.style) updateFont(element.style)
  }
  for (const element of doc.querySelectorAll<HTMLFontElement>('font[face]')) {
    element.face = withCanelaFallback(element.face.trim()).replace('"Canela Text"', 'Canela Text')
  }

  const defaults = doc.createElement('style')
  defaults.textContent = `${faces}\n:where(html){font-family:${CANELA_STACK}}`
  doc.head.insertBefore(defaults, doc.head.querySelector(':scope > style'))
}

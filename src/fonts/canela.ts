export const CANELA_FAMILY = '"Canela Text"'
export const CANELA_STACK = `${CANELA_FAMILY}, Georgia, serif`
export const CANELA_WEIGHTS = {
  400: 'Regular',
  500: 'Medium',
  700: 'Bold',
}

export function withCanelaFallback(family: string) {
  if (!family || /^initial$/i.test(family)) return CANELA_STACK
  if (/^(inherit|unset|revert|revert-layer)$/i.test(family)) return family
  const first = family.match(/^(?:"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|var\([^)]+\)|[^,]+)/i)?.[0]
  if (!first || /^["']?Canela Text["']?$/i.test(first.trim())) return family
  if (/^(serif|sans-serif|ui-serif|ui-sans-serif)$/i.test(first.trim())) return `${CANELA_FAMILY}, ${family}`
  return `${first}, ${CANELA_FAMILY}${family.slice(first.length)}`
}

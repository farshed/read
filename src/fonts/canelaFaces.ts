import { CANELA_FAMILY, CANELA_WEIGHTS } from './canela'

const files = import.meta.glob<string>('./canela/*.woff2', { eager: true, query: '?inline', import: 'default' })

export const canelaFaces = Object.entries(CANELA_WEIGHTS).flatMap(([weight, face]) =>
  ['normal', 'italic'].map((style) => {
    const name = face + (style === 'italic' ? 'Italic' : '')
    const url = files[`./canela/CanelaText-${name}.woff2`]
    return `@font-face{font-family:${CANELA_FAMILY};font-weight:${weight};font-style:${style};src:url("${url}") format("woff2")}`
  }),
).join('\n')

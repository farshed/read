import { expect, test } from 'bun:test'
import { readerCss } from '../src/engine/css'
import { readerStyle, upgradeSettings, useSettings } from '../src/store/settings'

const geometry = { mode: 'scroll', width: 800, height: 600, columns: 1, margin: 40, columnWidth: 720 } as const

function cssFor(font: string, weight: number) {
  return readerCss(readerStyle({ ...useSettings.getState(), customizations: { original: { font, weight } } }, false), geometry)
}

test('regular weight leaves the book alone', () => {
  expect(cssFor('original', 400)).not.toMatch(/font-weight|text-stroke/)
})

test('fonts with many weights use the real weight', () => {
  expect(cssFor('avenir', 500)).toContain('font-weight:500!important')
  expect(cssFor('avenir', 300)).toContain('b,strong{font-weight:700}')
  expect(cssFor('avenir', 500)).not.toContain('text-stroke')
})

test('other fonts are thickened up to their real bold', () => {
  expect(cssFor('georgia', 500)).toContain('-webkit-text-stroke-width:0.0130em')
  expect(cssFor('georgia', 700)).toContain('font-weight:700!important')
  expect(cssFor('georgia', 700)).not.toContain('text-stroke')
  expect(cssFor('georgia', 300)).not.toMatch(/font-weight|text-stroke/)
})

test('an old bold setting becomes a weight', () => {
  const old = { customizations: { paper: { bold: true, margin: 12 }, calm: { bold: false }, focus: undefined } }
  expect(upgradeSettings(old).customizations as object).toEqual({ paper: { weight: 700, margin: 12 }, calm: { weight: 400 }, focus: {} })
})

import { expect, test } from 'bun:test'
import { readerCss } from '../src/engine/css'
import { FONT_SCALES, readerStyle, upgradeSettings, useSettings } from '../src/store/settings'

const geometry = { mode: 'scroll', width: 800, height: 600, columns: 1, margin: 40, columnWidth: 720 } as const

function cssFor(font: string, weight: number) {
  return readerCss(readerStyle({ ...useSettings.getState(), customizations: { original: { font, weight } } }, false), geometry)
}

test('the default changes to 1.4 while other saved sizes stay the same', () => {
  expect(readerStyle(useSettings.getState(), false).fontScale).toBe(1.4)
  const migrated = (fontStep: number) => FONT_SCALES[upgradeSettings({ fontStep }).fontStep]
  expect(migrated(4)).toBe(1.4)
  expect(migrated(6)).toBe(1.35)
  expect(migrated(7)).toBe(1.5)
})

test('regular weight leaves the book alone', () => {
  expect(cssFor('original', 400)).not.toMatch(/font-weight|text-stroke/)
})

test('older horizontal margin settings keep the original vertical spacing', () => {
  const style = readerStyle({ ...useSettings.getState(), customizations: { original: { margin: 12 } } }, false)
  expect(style.margin).toBe(12)
  expect(style.verticalMargin).toBeNull()
  expect(readerCss(style, geometry)).toContain('padding:32px 0 56px')
  expect(readerCss({ ...style, verticalMargin: 8 }, geometry)).toContain('padding:48px 0 48px')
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

test('Canela uses Canela Text and maps saved trial weights to the closest available face', () => {
  for (const weight of [100, 300, 400, 500, 700, 900]) {
    const css = cssFor('canela', weight)
    expect(css).toContain('font-family:"Canela Text", Georgia, serif!important')
    expect(css).not.toContain('text-stroke')
    if (weight <= 400) expect(css).not.toContain('font-weight')
    else expect(css).toContain(`font-weight:${Math.min(weight, 700)}!important`)
  }
  expect(cssFor('canela', 600)).toContain('font-weight:700!important')
})

test('reader font choices fall back to Canela without overriding original book fonts', () => {
  expect(cssFor('original', 400)).not.toContain('font-family:')
  expect(cssFor('athelas', 400)).toContain('font-family:Athelas, "Canela Text", "Iowan Old Style"')
  expect(cssFor('avenir', 400)).toContain('font-family:"Avenir Next", "Canela Text", Avenir')
})

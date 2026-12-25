import { useState } from 'react'
import { ChevronDown } from 'lucide-react'
import { FONT_SCALES, typographyOf, useSettings, type Appearance, type Settings } from '../store/settings'
import { FONTS, THEMES, fontStack } from '../store/themes'

interface ChoiceProps<T extends string> {
  label: string
  value: T
  options: [T, string][]
  onChange: (value: T) => void
}

function Choice<T extends string>({ label, value, options, onChange }: ChoiceProps<T>) {
  return (
    <div className="setting">
      <span>{label}</span>
      <div className="segmented" role="group" aria-label={label}>
        {options.map(([id, name]) => (
          <button key={id} aria-pressed={value === id} onClick={() => onChange(id)}>
            {name}
          </button>
        ))}
      </div>
    </div>
  )
}

interface SliderProps {
  label: string
  value: number
  min: number
  max: number
  step: number
  display: string
  onChange: (value: number) => void
}

function Slider({ label, value, min, max, step, display, onChange }: SliderProps) {
  return (
    <label className="setting slider">
      <span>{label}</span>
      <input type="range" {...{ min, max, step, value }} onChange={(event) => onChange(event.target.valueAsNumber)} />
      <output>{display}</output>
    </label>
  )
}

export function AppearancePanel({ dark, fixedLayout }: { dark: boolean; fixedLayout: boolean }) {
  const settings = useSettings()
  const { update, customize } = settings
  const [showMore, setShowMore] = useState(false)
  const typography = typographyOf(settings)
  const justify = typography.justify === null ? 'book' : typography.justify ? 'on' : 'off'

  return (
    <aside className="panel panel-right appearance" aria-label="Themes and settings" data-floating>
      {!fixedLayout && (
        <>
          <div className="font-size">
            <button aria-label="Smaller text" disabled={settings.fontStep === 0} onClick={() => settings.stepFont(-1)}>
              <small>A</small>
            </button>
            <span className="font-dots" aria-label={`Text size ${settings.fontStep + 1} of ${FONT_SCALES.length}`}>
              {FONT_SCALES.map((scale, index) => (
                <i key={scale} data-on={index <= settings.fontStep || undefined} />
              ))}
            </span>
            <button
              aria-label="Larger text"
              disabled={settings.fontStep === FONT_SCALES.length - 1}
              onClick={() => settings.stepFont(1)}
            >
              <big>A</big>
            </button>
          </div>
          <div className="themes" role="group" aria-label="Theme">
            {THEMES.map((theme) => {
              const { background, text } = dark ? theme.dark : theme.light
              return (
                <button
                  key={theme.id}
                  aria-pressed={settings.theme === theme.id}
                  onClick={() => update({ theme: theme.id })}
                  style={{
                    background,
                    color: text,
                    fontFamily: fontStack(theme.typography.font) ?? 'ui-serif, Georgia, serif',
                    fontWeight: theme.typography.bold ? 700 : 400,
                  }}
                >
                  <span>Aa</span>
                  {theme.name}
                </button>
              )
            })}
          </div>
        </>
      )}
      <Choice<Appearance>
        label="Appearance"
        value={settings.appearance}
        options={[
          ['light', 'Light'],
          ['dark', 'Dark'],
          ['system', 'Match System'],
        ]}
        onChange={(appearance) => update({ appearance })}
      />
      {!fixedLayout && (
        <Choice<Settings['layout']>
          label="Reading"
          value={settings.layout}
          options={[
            ['paged', 'Pages'],
            ['scroll', 'Scroll'],
          ]}
          onChange={(layout) => update({ layout })}
        />
      )}
      {(fixedLayout || settings.layout === 'paged') && (
        <>
          <Choice<Settings['columns']>
            label="Pages shown"
            value={settings.columns}
            options={[
              ['auto', 'Auto'],
              ['one', 'One'],
              ['two', 'Two'],
            ]}
            onChange={(columns) => update({ columns })}
          />
          <Choice<Settings['transition']>
            label="Page turn"
            value={settings.transition}
            options={[
              ['slide', 'Slide'],
              ['fade', 'Fade'],
              ['none', 'None'],
            ]}
            onChange={(transition) => update({ transition })}
          />
        </>
      )}
      {!fixedLayout && (
        <>
          <button className="disclosure" aria-expanded={showMore} onClick={() => setShowMore(!showMore)}>
            Customize Theme <ChevronDown />
          </button>
          {showMore && (
            <div className="customize">
              <label className="setting">
                <span>Font</span>
                <select value={typography.font} onChange={(event) => customize({ font: event.target.value })}>
                  {FONTS.map((font) => (
                    <option key={font.id} value={font.id}>
                      {font.name}
                    </option>
                  ))}
                </select>
              </label>
              <label className="setting">
                <span>Bold text</span>
                <input type="checkbox" className="switch" checked={typography.bold} onChange={(event) => customize({ bold: event.target.checked })} />
              </label>
              <Choice
                label="Justify text"
                value={justify}
                options={[
                  ['book', 'Original'],
                  ['on', 'On'],
                  ['off', 'Off'],
                ]}
                onChange={(value) => customize({ justify: value === 'book' ? null : value === 'on' })}
              />
              <Slider
                label="Line spacing"
                value={typography.lineHeight ?? 1}
                min={1}
                max={2.4}
                step={0.1}
                display={typography.lineHeight ? typography.lineHeight.toFixed(1) : 'Original'}
                onChange={(value) => customize({ lineHeight: value <= 1 ? null : value })}
              />
              <Slider
                label="Letter spacing"
                value={typography.letterSpacing}
                min={0}
                max={0.15}
                step={0.01}
                display={`${Math.round(typography.letterSpacing * 100)}%`}
                onChange={(letterSpacing) => customize({ letterSpacing })}
              />
              <Slider
                label="Word spacing"
                value={typography.wordSpacing}
                min={0}
                max={0.6}
                step={0.05}
                display={`${Math.round(typography.wordSpacing * 100)}%`}
                onChange={(wordSpacing) => customize({ wordSpacing })}
              />
              <Slider
                label="Margins"
                value={typography.margin}
                min={3}
                max={24}
                step={1}
                display={`${typography.margin}%`}
                onChange={(margin) => customize({ margin })}
              />
              <button className="button" onClick={settings.resetTheme}>
                Reset Theme
              </button>
            </div>
          )}
        </>
      )}
    </aside>
  )
}

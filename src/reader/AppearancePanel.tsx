import { useState } from 'react'
import { ChevronDown, ZoomIn, ZoomOut } from 'lucide-react'
import { DESKS, LIGHTS, type DeskId, type LightId } from '../book3d/looks'
import { FONT_SCALES, typographyOf, type Appearance, type Settings, type SettingsStore } from '../store/settings'
import { FONTS, THEMES, fontById, fontStack, fontWeights, weightFor } from '../store/themes'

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
          <button key={id} aria-pressed={value === id} onClick={() => value !== id && onChange(id)}>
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
      <input type="range" aria-valuetext={display} {...{ min, max, step, value }} onChange={(event) => onChange(event.target.valueAsNumber)} />
      <output>{display}</output>
    </label>
  )
}

const WEIGHT_NAMES: Record<number, string> = { 300: 'Light', 400: 'Regular', 500: 'Medium', 600: 'Semibold', 700: 'Bold', 800: 'Heavy' }

interface ReadingOptionsProps {
  settings: SettingsStore
  fixedLayout: boolean
  onZoom: (step: -1 | 0 | 1) => void
}

function ReadingOptions({ settings, fixedLayout, onZoom }: ReadingOptionsProps) {
  const { update, book3d } = settings
  const layout = fixedLayout && settings.layout === 'scroll' ? 'paged' : settings.layout
  return (
    <>
      <Choice<Settings['layout']>
        label="Reading"
        value={layout}
        options={
          fixedLayout
            ? [
                ['paged', 'Pages'],
                ['book', '3D Book'],
              ]
            : [
                ['paged', 'Pages'],
                ['scroll', 'Scroll'],
                ['book', '3D Book'],
              ]
        }
        onChange={(value) => update({ layout: value })}
      />
      {(fixedLayout || layout === 'book') && (
        <div className="setting">
          <span>Zoom</span>
          <div className="segmented" role="group" aria-label="Zoom">
            <button aria-label="Zoom out" onClick={() => onZoom(-1)}>
              <ZoomOut />
            </button>
            <button onClick={() => onZoom(0)}>Fit</button>
            <button aria-label="Zoom in" onClick={() => onZoom(1)}>
              <ZoomIn />
            </button>
          </div>
        </div>
      )}
      {layout === 'book' && (
        <>
          <label className="setting">
            <span>Desk</span>
            <select value={book3d.desk} onChange={(event) => update({ book3d: { ...book3d, desk: event.target.value as DeskId } })}>
              {Object.entries(DESKS).map(([id, desk]) => (
                <option key={id} value={id}>
                  {desk.name}
                </option>
              ))}
            </select>
          </label>
          <Choice<LightId>
            label="Light"
            value={book3d.light}
            options={Object.entries(LIGHTS).map(([id, light]) => [id as LightId, light.name])}
            onChange={(light) => update({ book3d: { ...book3d, light } })}
          />
          <Slider
            label="Tilt"
            value={book3d.tilt}
            min={0}
            max={45}
            step={1}
            display={`${book3d.tilt}°`}
            onChange={(tilt) => update({ book3d: { ...book3d, tilt } })}
          />
          <label className="setting">
            <span>Page sound</span>
            <input
              type="checkbox"
              className="switch"
              checked={book3d.sound}
              onChange={(event) => update({ book3d: { ...book3d, sound: event.target.checked } })}
            />
          </label>
        </>
      )}
      {layout === 'paged' && (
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
    </>
  )
}

type AppearancePanelProps = { dark: boolean } & (
  | ReadingOptionsProps
  | { settings: SettingsStore; fixedLayout: boolean; links: boolean; onLinksChange: (links: boolean) => void; onRestore: () => void }
)

export function AppearancePanel(props: AppearancePanelProps) {
  const { dark, settings, fixedLayout } = props
  const preview = 'onRestore' in props
  const { update, customize } = settings
  const [showMore, setShowMore] = useState(preview)
  const typography = typographyOf(settings)
  const font = fontById(typography.font)
  const weights = fontWeights(font)
  const weight = weightFor(font, typography.weight)
  const justify = typography.justify === null ? 'book' : typography.justify ? 'on' : 'off'

  return (
    <aside className={preview ? 'pdf-settings appearance' : 'panel panel-right appearance'} aria-label="Themes and settings" data-floating>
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
                  onClick={() => settings.theme !== theme.id && update({ theme: theme.id })}
                  style={{
                    background,
                    color: text,
                    fontFamily: fontStack(theme.typography.font) ?? 'ui-serif, Georgia, serif',
                    fontWeight: theme.typography.weight,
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
      {(!preview || !fixedLayout) && (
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
      )}
      {preview && (
        <Choice
          label="Links"
          value={props.links ? 'links' : 'text'}
          options={[['links', 'Clickable'], ['text', 'Regular text']]}
          onChange={(value) => props.onLinksChange(value === 'links')}
        />
      )}
      {!preview && <ReadingOptions settings={settings} fixedLayout={fixedLayout} onZoom={props.onZoom} />}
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
              <Slider
                label="Font weight"
                value={weights.indexOf(weight)}
                min={0}
                max={weights.length - 1}
                step={1}
                display={WEIGHT_NAMES[weight] ?? String(weight)}
                onChange={(value) => customize({ weight: weights[value] })}
              />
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
              <div role="group" aria-label="Margins">
                <strong>Margins</strong>
                <Slider
                  label="Horizontal"
                  value={typography.margin}
                  min={preview ? 0 : 3}
                  max={24}
                  step={1}
                  display={`${typography.margin}%`}
                  onChange={(margin) => customize({ margin })}
                />
                <Slider
                  label="Vertical"
                  value={typography.verticalMargin ?? -1}
                  min={-1}
                  max={24}
                  step={1}
                  display={typography.verticalMargin === null ? 'Auto' : `${typography.verticalMargin}%`}
                  onChange={(value) => customize({ verticalMargin: value < 0 ? null : value })}
                />
              </div>
              {!preview && <button className="button" onClick={settings.resetTheme}>Reset Theme</button>}
            </div>
          )}
        </>
      )}
      {preview && <button className="button" onClick={props.onRestore}>Restore Reader Settings</button>}
    </aside>
  )
}

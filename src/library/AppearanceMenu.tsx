import { DropdownMenu } from 'radix-ui'
import { Check, Monitor, Moon, Sun } from 'lucide-react'
import { useSettings, type Appearance } from '../store/settings'

const OPTIONS = [
  { value: 'light', label: 'Light', Icon: Sun },
  { value: 'dark', label: 'Dark', Icon: Moon },
  { value: 'system', label: 'Match System', Icon: Monitor },
] as const

export function AppearanceMenu() {
  const appearance = useSettings((state) => state.appearance)
  const update = useSettings((state) => state.update)
  const { Icon } = OPTIONS.find((option) => option.value === appearance) ?? OPTIONS[2]

  return (
    <DropdownMenu.Root>
      <DropdownMenu.Trigger className="icon-button" aria-label="Appearance" title="Appearance">
        <Icon />
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content className="menu" align="end" collisionPadding={8}>
          <DropdownMenu.RadioGroup value={appearance} onValueChange={(value) => update({ appearance: value as Appearance })}>
            {OPTIONS.map(({ value, label }) => (
              <DropdownMenu.RadioItem key={value} value={value} className="menu-item checkable">
                <DropdownMenu.ItemIndicator>
                  <Check />
                </DropdownMenu.ItemIndicator>
                {label}
              </DropdownMenu.RadioItem>
            ))}
          </DropdownMenu.RadioGroup>
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  )
}

import { Select } from "../../shared/ui/Select"
import type { ReactNode } from "react"
import { IconHelp } from "../../shared/ui/icons"
import { IconTipButton } from "../../shared/ui/Tip"

type ChoiceOption<T extends string | number> = { id: T; label: string }

type SelectOption<T extends string | number> = { id: T; label: string }

export function HelpTip({ tip }: { tip: string }) {
  return (
    <IconTipButton className="settings-help" tip={tip}>
      <IconHelp />
    </IconTipButton>
  )
}

function SettingsLabel({ label, hint }: { label: string; hint?: string }) {
  return (
    <span className="settings-label">
      <span className="settings-label-text">{label}</span>
      {hint ? <HelpTip tip={hint} /> : null}
    </span>
  )
}

export function ChoiceRow<T extends string | number>({
  label,
  value,
  options,
  hint,
  onChange,
}: {
  label: string
  value: T
  options: ChoiceOption<T>[]
  hint?: string
  onChange: (value: T) => void
}) {
  return (
    <div className="settings-row">
      <SettingsLabel hint={hint} label={label} />
      <div className="settings-control">
        <div className="settings-choices">
          {options.map((option) => (
            <button
              aria-pressed={option.id === value}
              className={option.id === value ? "is-on" : undefined}
              key={String(option.id)}
              onClick={() => onChange(option.id)}
              type="button"
            >
              {option.label}
            </button>
          ))}
        </div>
      </div>
    </div>
  )
}

export function ToggleRow({
  label,
  hint,
  checked,
  disabled,
  onChange,
}: {
  label: string
  hint?: string
  checked: boolean
  disabled?: boolean
  onChange: (value: boolean) => void
}) {
  return (
    <label className={`settings-row settings-toggle${disabled ? " is-disabled" : ""}`}>
      <span className="settings-toggle-copy">
        <SettingsLabel label={label} />
        {hint && <span className="settings-hint">{hint}</span>}
      </span>
      <input type="checkbox" aria-label={label} checked={checked} disabled={disabled}
        onChange={event => onChange(event.target.checked)} />
    </label>
  )
}

export function SelectRow<T extends string | number>({
  label,
  value,
  options,
  hint,
  disabled,
  onChange,
}: {
  label: string
  value: T
  options: SelectOption<T>[]
  hint?: string
  disabled?: boolean
  onChange: (value: T) => void
}) {
  return (
    <div className="settings-row">
      <SettingsLabel hint={hint} label={label} />
      <div className="settings-control">
        <Select
          aria-label={label}
          className="settings-select"
          disabled={disabled}
          onChange={(event) => {
            const next = options.find((option) => String(option.id) === event.target.value)
            if (next) onChange(next.id)
          }}
          value={String(value)}
        >
          {options.map((option) => (
            <option key={String(option.id)} value={String(option.id)}>
              {option.label}
            </option>
          ))}
        </Select>
      </div>
    </div>
  )
}

export function SettingsActionRow({
  label,
  hint,
  children,
}: {
  label: string
  hint?: string
  children: ReactNode
}) {
  return (
    <div className="settings-row">
      <SettingsLabel hint={hint} label={label} />
      <div className="settings-actions">{children}</div>
    </div>
  )
}

export function SliderRow({
  label,
  hint,
  value,
  min,
  max,
  onChange,
}: {
  label: string
  hint?: string
  value: number
  min: number
  max: number
  onChange: (value: number) => void
}) {
  return (
    <div className="settings-row">
      <SettingsLabel hint={hint} label={label} />
      <div className="settings-control">
        <div className="settings-slider">
          <input
            aria-label={label}
            max={max}
            min={min}
            onChange={(event) => onChange(Number(event.target.value))}
            type="range"
            value={value}
          />
          <span className="settings-slider-value">{value}</span>
        </div>
      </div>
    </div>
  )
}

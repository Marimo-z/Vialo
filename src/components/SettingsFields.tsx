import { Select } from "./Select"
import { useId, type ReactNode } from "react"
import { IconHelp } from "./icons"
import { IconTipButton } from "./Tip"

type ChoiceOption<T extends string | number> = { id: T; label: string }

type RadioOption<T extends string | number> = {
  id: T
  label: string
  description?: string
}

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
    <div className={`settings-row${disabled ? " is-disabled" : ""}`}>
      <SettingsLabel label={label} />
      <label className="settings-toggle">
        <input
          checked={checked}
          disabled={disabled}
          onChange={(event) => onChange(event.target.checked)}
          type="checkbox"
        />
        {hint ? <span className="settings-hint">{hint}</span> : null}
      </label>
    </div>
  )
}

export function SelectRow<T extends string | number>({
  label,
  value,
  options,
  hint,
  onChange,
}: {
  label: string
  value: T
  options: SelectOption<T>[]
  hint?: string
  onChange: (value: T) => void
}) {
  return (
    <div className="settings-row">
      <SettingsLabel hint={hint} label={label} />
      <div className="settings-control">
        <Select
          aria-label={label}
          className="settings-select"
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

export function RadioRow<T extends string | number>({
  label,
  value,
  options,
  hint,
  onChange,
}: {
  label: string
  value: T
  options: RadioOption<T>[]
  hint?: string
  onChange: (value: T) => void
}) {
  const name = useId()
  return (
    <div className="settings-row settings-row-top">
      <SettingsLabel label={label} />
      <div className="settings-control">
        <div className="settings-radios" role="radiogroup" aria-label={label}>
          {options.map((option) => {
            const id = `${name}-${String(option.id)}`
            return (
              <label className="settings-radio" htmlFor={id} key={String(option.id)}>
                <input
                  checked={option.id === value}
                  id={id}
                  name={name}
                  onChange={() => onChange(option.id)}
                  type="radio"
                  value={String(option.id)}
                />
                <span className="settings-radio-text">
                  <span className="settings-radio-label">{option.label}</span>
                  {option.description ? (
                    <span className="settings-radio-desc">{option.description}</span>
                  ) : null}
                </span>
              </label>
            )
          })}
        </div>
        {hint ? <span className="settings-hint">{hint}</span> : null}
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

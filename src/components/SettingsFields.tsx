type ChoiceOption<T extends string | number> = { id: T; label: string }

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
      <span className="settings-label">{label}</span>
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
        {hint ? <span className="settings-hint">{hint}</span> : null}
      </div>
    </div>
  )
}

export function ToggleRow({
  label,
  hint,
  checked,
  onChange,
}: {
  label: string
  hint: string
  checked: boolean
  onChange: (value: boolean) => void
}) {
  return (
    <div className="settings-row">
      <span className="settings-label">{label}</span>
      <label className="settings-toggle">
        <input checked={checked} onChange={(event) => onChange(event.target.checked)} type="checkbox" />
        <span className="settings-hint">{hint}</span>
      </label>
    </div>
  )
}

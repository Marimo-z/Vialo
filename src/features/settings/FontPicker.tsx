import { useEffect, useId, useLayoutEffect, useRef, useState } from "react"
import { invoke } from "@tauri-apps/api/core"
import { t, type Key } from "../../shared/i18n"
import { IconPlus } from "../../shared/ui/icons"
import { EDITOR_FONT_PRESETS, EDITOR_FONTS } from "./appearance"
import { customFamily, importedFonts, importFont, loadImportedFont } from "./fonts"
import { setEditorFont } from "./prefs"

const labels: Record<(typeof EDITOR_FONT_PRESETS)[number], Key> = {
  default: "fontDefault", serif: "fontSerif", sans: "fontSans", songti: "fontSongti",
}

function nameOf(key: string) {
  return key.includes(":") ? key.slice(key.indexOf(":") + 1) : t(labels[key as keyof typeof labels])
}

function Sample({ font }: { font: string }) {
  const [loaded, setLoaded] = useState({ key: "", family: "" })
  useEffect(() => {
    if (!font.startsWith("file:")) return
    let active = true
    void loadImportedFont(font).then(family => {
      if (active) setLoaded({ key: font, family })
    }).catch(() => {})
    return () => { active = false }
  }, [font])
  const fontFamily = loaded.key === font ? loaded.family : EDITOR_FONTS[font] ?? customFamily(font)
  return <div className="font-sample" style={{ fontFamily }}>{t("editorFont")} · Vialo Aa 123</div>
}

export function FontPicker({ value, onChange = setEditorFont }: { value: string; onChange?: (key: string) => void }) {
  const id = useId()
  const root = useRef<HTMLDivElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  const panel = useRef<HTMLDivElement>(null)
  const input = useRef<HTMLInputElement>(null)
  const [open, setOpen] = useState(false)
  const [system, setSystem] = useState<string[]>([])
  const [files, setFiles] = useState<string[]>([])
  const [query, setQuery] = useState("")
  const [active, setActive] = useState(value)
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    void invoke<string[]>("system_fonts").then(setSystem).catch(() => setSystem([]))
    void importedFonts().then(setFiles).catch(() => setFiles([]))
  }, [])

  function close() {
    setOpen(false)
    trigger.current?.focus({ preventScroll: true })
  }

  useLayoutEffect(() => {
    const popup = panel.current
    const button = trigger.current
    if (!open || !popup || !button) return
    if (popup.showPopover) popup.showPopover()
    else popup.removeAttribute("popover")
    const box = button.getBoundingClientRect()
    const below = innerHeight - box.bottom - 14
    const above = box.top - 14
    const up = below < 350 && above > below
    popup.style.maxHeight = Math.max(180, up ? above : below) + "px"
    popup.style.left = Math.max(8, Math.min(box.right - popup.offsetWidth, innerWidth - popup.offsetWidth - 8)) + "px"
    popup.style.top = Math.max(8, Math.min(up ? box.top - popup.offsetHeight - 6 : box.bottom + 6,
      innerHeight - popup.offsetHeight - 8)) + "px"
    popup.querySelector("input")?.focus({ preventScroll: true })
    popup.querySelector('[aria-selected="true"]')?.scrollIntoView?.({ block: "nearest" })

    const outside = (event: Event) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false)
    }
    const escape = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || event.isComposing || event.keyCode === 229) return
      event.preventDefault()
      event.stopPropagation()
      close()
    }
    const pane = button.closest(".settings-pane, .pdf-controls")
    const hide = () => setOpen(false)
    pane?.addEventListener("scroll", hide)
    window.addEventListener("resize", hide)
    window.addEventListener("keydown", escape, true)
    document.addEventListener("pointerdown", outside, true)
    document.addEventListener("focusin", outside)
    return () => {
      pane?.removeEventListener("scroll", hide)
      window.removeEventListener("resize", hide)
      window.removeEventListener("keydown", escape, true)
      document.removeEventListener("pointerdown", outside, true)
      document.removeEventListener("focusin", outside)
    }
  }, [open])

  function choose(key: string) {
    setFailed(false)
    onChange(key)
    close()
  }

  async function add(file: File) {
    try {
      const key = await importFont(file)
      setFiles(await importedFonts())
      choose(key)
    } catch {
      setFailed(true)
      close()
    }
  }

  const term = query.trim().toLowerCase()
  const groups = open ? [
    { label: t("fontPresets"), keys: EDITOR_FONT_PRESETS },
    { label: t("fontImported"), keys: files },
    { label: t("fontSystem"), keys: system.map(name => "system:" + name) },
  ].map(group => ({ ...group, keys: group.keys.filter(key => nameOf(key).toLowerCase().includes(term)) })) : []
  const matches = groups.flatMap(group => group.keys)
  const selected = matches.indexOf(active)
  const index = selected >= 0 ? selected : 0
  const preview = matches[index]
  const positions = new Map(matches.map((key, i) => [key, i]))

  return (
    <div className="settings-row font-picker" ref={root}>
      <label className="settings-label" htmlFor={id}>{t("editorFont")}</label>
      <div className="settings-control">
        <button type="button" className="font-trigger" ref={trigger} id={id} aria-expanded={open} aria-haspopup="listbox"
          data-tip={nameOf(value)} onClick={() => { setQuery(""); setActive(value); setFailed(false); setOpen(!open) }}>
          <span>{nameOf(value)}</span>
          <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true">
            <path d="M3 5l4 4 4-4" fill="none" stroke="currentColor" strokeWidth="1.6" />
          </svg>
        </button>
        {open && <div className="font-panel" popover="manual" ref={panel}>
          <input type="search" role="combobox" aria-expanded="true" aria-controls={id + "-list"}
            aria-activedescendant={preview ? id + "-" + index : undefined}
            aria-label={t("fontSearch")} placeholder={t("fontSearch")} value={query}
            onChange={event => {
              setQuery(event.target.value)
              setActive("")
              const list = document.getElementById(id + "-list")
              if (list) list.scrollTop = 0
            }}
            onKeyDown={event => {
              if (event.nativeEvent.isComposing || event.keyCode === 229 || !matches.length) return
              if (event.key === "Enter") {
                event.preventDefault()
                choose(preview)
              } else if (event.key === "ArrowDown" || event.key === "ArrowUp") {
                event.preventDefault()
                const next = (index + (event.key === "ArrowDown" ? 1 : -1) + matches.length) % matches.length
                setActive(matches[next])
                document.getElementById(id + "-" + next)?.scrollIntoView?.({ block: "nearest" })
              }
            }} />
          <div className="font-list" id={id + "-list"} role="listbox" aria-label={t("editorFont")} onMouseDown={event => event.preventDefault()}>
            {groups.map(({ label, keys }) => keys.length > 0 && (
              <div key={label} role="group" aria-label={label}>
                <div className="font-group">{label}</div>
                {keys.map(key => (
                  <div key={key} id={id + "-" + positions.get(key)} role="option" aria-selected={key === value}
                    className={key === preview ? "is-active" : undefined}
                    onMouseEnter={() => setActive(key)}
                    onClick={() => choose(key)}>{nameOf(key)}</div>
                ))}
              </div>
            ))}
            {!preview && <div className="font-empty">{t("noMatches")}</div>}
          </div>
          <Sample font={preview ?? value} />
          <button type="button" className="font-import" onClick={() => input.current?.click()}>
            <IconPlus width={15} height={15} />{t("importFont")}<small>TTF / OTF</small>
          </button>
        </div>}
        <input hidden ref={input} type="file" accept=".ttf,.otf" onChange={event => {
          const file = event.target.files?.[0]
          event.target.value = ""
          if (file) void add(file)
        }} />
        {failed && <span role="alert">{t("fontError")}</span>}
      </div>
    </div>
  )
}

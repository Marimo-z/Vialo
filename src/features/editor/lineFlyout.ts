import { t } from "../../shared/i18n"
import { placeFlyout } from "../../shared/lib/placeMenu"
import { toolIcon, type Item } from "./bodyOverlay"

export type LineCommands = { actions: Item[]; conversions: Item[] }


function separator() {
  const el = document.createElement("div")
  el.className = "ctx-sep"
  el.role = "separator"
  return el
}

export function lineFlyout(
  menu: HTMLElement,
  levels: HTMLButtonElement[],
  commands: LineCommands,
  current: number,
  close: () => void,
) {
  menu.classList.add("line-block-menu")
  const sub = document.createElement("div")
  sub.className = "ctx-sub line-conversions"
  sub.role = "menu"
  sub.setAttribute("aria-label", t("turnInto"))
  sub.hidden = true
  sub.append(...levels, separator())
  function button([name, run]: Item) {
    const item = document.createElement("button")
    item.type = "button"
    item.role = "menuitem"
    item.tabIndex = -1
    item.append(toolIcon(name), name)
    item.onclick = () => {
      close()
      run()
    }
    return item
  }
  for (const command of commands.conversions) {
    if (command[0] === t("quote")) sub.append(separator())
    sub.append(button(command))
  }
  const trigger = button([t("turnInto"), () => {}])
  const arrow = document.createElement("span")
  arrow.className = "ctx-arrow"
  arrow.textContent = "›"
  trigger.append(arrow)
  trigger.setAttribute("aria-haspopup", "menu")
  trigger.setAttribute("aria-expanded", "false")
  menu.append(trigger, sub)
  let leaveTimer: number | undefined
  const keepOpen = () => clearTimeout(leaveTimer)
  sub.onpointerenter = keepOpen
  function show(focus: boolean) {
    keepOpen()
    sub.hidden = false
    trigger.classList.add("is-open")
    trigger.setAttribute("aria-expanded", "true")
    const pos = placeFlyout(menu.getBoundingClientRect(), sub.offsetWidth, sub.offsetHeight)
    sub.style.left = pos.left + "px"
    sub.style.top = pos.top + "px"
    if (focus) levels[current].focus()
  }
  function hide() {
    keepOpen()
    sub.hidden = true
    trigger.classList.remove("is-open")
    trigger.setAttribute("aria-expanded", "false")
  }
  trigger.onpointerenter = () => show(false)
  trigger.onclick = () => show(true)
  for (const command of commands.actions) {
    const item = button(command)
    if (command[0] === t("delete")) {
      menu.append(separator())
      item.className = "bt-danger"
    }
    item.onpointerenter = () => {
      if (sub.hidden) return
      keepOpen()
      leaveTimer = window.setTimeout(() => {
        if (menu.isConnected) hide()
      }, 260)
    }
    item.onfocus = hide
    menu.append(item)
  }
  menu.onkeydown = (e) => {
    const child = sub.contains(e.target as Node)
    const items = Array.from((child ? sub : menu).querySelectorAll<HTMLButtonElement>(":scope > button"))
    const index = items.indexOf(document.activeElement as HTMLButtonElement)
    switch (e.key) {
      case "ArrowRight":
        if (e.target !== trigger) return
        show(true)
        break
      case "ArrowLeft":
        if (!child) return
        hide()
        trigger.focus()
        break
      case "Escape":
        if (!sub.hidden) {
          hide()
          trigger.focus()
        } else close()
        break
      case "ArrowDown":
        items[(index + 1) % items.length].focus()
        break
      case "ArrowUp":
        items[(index + items.length - 1) % items.length].focus()
        break
      case "Home":
        items[0].focus()
        break
      case "End":
        items[items.length - 1].focus()
        break
      default:
        return
    }
    e.preventDefault()
    e.stopPropagation()
  }
  return trigger
}

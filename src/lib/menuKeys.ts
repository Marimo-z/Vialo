/** Move within a menu without invoking a command or landing on disabled items. */
export function moveMenuFocus(event: KeyboardEvent, menu: Element | null | undefined) {
  if (!menu || event.defaultPrevented || event.isComposing || event.altKey || event.metaKey || event.ctrlKey) return
  if (!["ArrowDown", "ArrowUp", "Home", "End"].includes(event.key)) return
  const items = [...menu.querySelectorAll<HTMLButtonElement>("button:not(:disabled)")]
  if (!items.length) return
  event.preventDefault()
  const current = items.findIndex(item => item === document.activeElement)
  const last = items.length - 1
  const index = event.key === "Home" ? 0 : event.key === "End" ? last
    : event.key === "ArrowDown" ? (current + 1) % items.length : current <= 0 ? last : current - 1
  items[index].focus()
}

import { useLayoutEffect, useRef } from "react"
import { editorBridge } from "../../features/editor/bridge"
import { useWorkspace } from "../../features/workspace/store"

const modal = '[role="dialog"][aria-modal="true"]'
const controls = 'button, input:not([type="hidden"]), select, textarea, a[href], [tabindex], [contenteditable="true"]'

function tabStops(root: HTMLElement) {
  return [...root.querySelectorAll<HTMLElement>(controls)].filter((element) =>
    element.tabIndex >= 0 && !element.matches(":disabled") && !element.closest("[hidden], [inert]"),
  )
}

function topDialog() {
  return [...document.querySelectorAll<HTMLElement>(modal)].at(-1)
}

// Each mounted dialog owns its key handling. Use layout cleanup for restoration:
// a newly opened dialog/tab can then take focus without racing a restore timer.
export function useDialogFocus<T extends HTMLElement>(session: object | boolean | null, dismiss: () => void) {
  const ref = useRef<T>(null)
  const onDismiss = useRef(dismiss)
  useLayoutEffect(() => { onDismiss.current = dismiss }, [dismiss])

  useLayoutEffect(() => {
    const root = ref.current
    if (!session || !root) return
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null
    const tab = useWorkspace.getState().activeId
    const initial = () => root.matches("[data-dialog-initial]") ? root :
      root.querySelector<HTMLElement>("[data-dialog-initial]") ?? tabStops(root)[0] ?? root
    if (topDialog() === root) initial().focus({ preventScroll: true })

    function onKey(event: KeyboardEvent) {
      if (event.key !== "Escape" && event.key !== "Tab") return
      if (!root || event.defaultPrevented || event.isComposing || event.keyCode === 229 || topDialog() !== root) return
      if (event.key === "Escape") {
        event.preventDefault()
        event.stopPropagation()
        if (!event.repeat) onDismiss.current()
      } else if (event.key === "Tab" && !event.ctrlKey && !event.metaKey && !event.altKey) {
        const stops = tabStops(root)
        const first = stops[0] ?? root
        const last = stops.at(-1) ?? root
        const current = document.activeElement
        if (!current || !root.contains(current) || current === root || (event.shiftKey ? current === first : current === last)) {
          event.preventDefault()
          const next = event.shiftKey ? last : first
          next.focus()
        }
      }
    }
    function onFocus(event: FocusEvent) {
      if (root && topDialog() === root && event.target instanceof Node && !root.contains(event.target)) {
        initial().focus({ preventScroll: true })
      }
    }
    document.addEventListener("keydown", onKey, true)
    document.addEventListener("focusin", onFocus)
    return () => {
      document.removeEventListener("keydown", onKey, true)
      document.removeEventListener("focusin", onFocus)
      const current = document.activeElement
      if (current && current !== document.body && !root.contains(current)) return
      if (tab !== useWorkspace.getState().activeId) return
      if (opener?.isConnected && opener !== document.body && !root.contains(opener)) {
        opener.focus({ preventScroll: true })
      } else {
        editorBridge.current?.view?.focus()
      }
    }
  }, [session])
  return ref
}

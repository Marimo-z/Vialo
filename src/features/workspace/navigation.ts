import { editorBridge } from "../editor/bridge"
import { useWorkspace } from "./store"

type Point = { id: string; cursor: number; scrollTop: number }
const back: Point[] = []
const forward: Point[] = []
let moving = false

function point(id: string | null) {
  const bridge = editorBridge.current
  if (!id || !bridge || bridge.getDocument?.()?.id !== id) return
  return { id, ...bridge.getViewState() }
}

export function recordJump(id: string | null) {
  const from = point(id)
  if (moving || !from) return
  back.push(from)
  if (back.length > 100) back.shift()
  forward.length = 0
}

export function trackNavigation() {
  back.length = forward.length = 0
  return useWorkspace.subscribe((state, previous) => {
    if (state.activeId === previous.activeId) return
    const from = point(previous.activeId)
    if (!from) return
    recordJump(from.id)
    const path = previous.tabs.find(tab => tab.id === from.id)?.path
    if (state.tabs.some(tab => tab.id === from.id)) state.setTabViews({ ...state.tabViews, [path ?? from.id]: { cursor: from.cursor, scrollTop: from.scrollTop } })
  })
}

export function navigate(reverse: boolean) {
  const state = useWorkspace.getState()
  const here = point(state.activeId)
  if (!here) return
  const stack = reverse ? back : forward
  while (stack.length) {
    const target = stack.pop()!
    if (!state.tabs.some(tab => tab.id === target.id)) continue
    const opposite = reverse ? forward : back
    opposite.push(here)
    moving = true
    try {
      state.setActive(target.id)
      editorBridge.current?.scrollToDocument(target.id, target.cursor, target.scrollTop)
    } finally {
      moving = false
    }
    break
  }
}

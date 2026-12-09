import { useEffect, useLayoutEffect, useRef, useState } from "react"
import { t } from "../i18n"
import { noteTitle } from "../lib/paths"
import { anchorFromPoint, type MenuAnchor } from "../lib/placeMenu"
import { tabOverflowState } from "../lib/tabOverflow"
import { toggleAiPanel } from "../prefs"
import { useWorkspace } from "../store"
import {
  activateTab,
  closeAllTabs,
  closeOtherTabs,
  closeSavedTabs,
  closeTab,
  closeTabsToRight,
  newUntitled,
} from "../workspace"
import { FloatingMenu } from "./FloatingMenu"
import { IconChevronLeft, IconChevronRight, IconPlus } from "./icons"
import { IconTipButton, TipButton } from "./Tip"

type TabMenu = { id: string; anchor: MenuAnchor }

export function TabStrip() {
  const tabs = useWorkspace((state) => state.tabs)
  const activeId = useWorkspace((state) => state.activeId)
  const dirty = useWorkspace((state) => state.dirty)
  const toolbarVisible = useWorkspace((state) => state.toolbarVisible)
  const aiPanelOpen = useWorkspace((state) => state.aiPanelOpen)
  const [menu, setMenu] = useState<TabMenu | null>(null)
  const [edges, setEdges] = useState({ left: false, right: false })
  const rail = useRef<HTMLDivElement>(null)

  function syncEdges() {
    const node = rail.current
    if (!node) return
    const next = tabOverflowState(node.scrollLeft, node.clientWidth, node.scrollWidth)
    setEdges((current) => (current.left === next.left && current.right === next.right ? current : next))
  }

  function scrollByPage(direction: -1 | 1) {
    const node = rail.current
    if (!node) return
    node.scrollBy({ left: direction * Math.max(120, node.clientWidth * 0.7), behavior: "smooth" })
  }

  useLayoutEffect(() => {
    const node = rail.current
    if (!node) return
    syncEdges()
    const frame = requestAnimationFrame(syncEdges)
    const observer = new ResizeObserver(syncEdges)
    observer.observe(node)
    return () => {
      cancelAnimationFrame(frame)
      observer.disconnect()
    }
  }, [tabs.length, toolbarVisible, aiPanelOpen])

  useLayoutEffect(() => {
    const node = rail.current
    if (!node || !activeId) return
    const active = node.querySelector<HTMLElement>(`.tab[data-tab-id="${CSS.escape(activeId)}"]`)
    active?.scrollIntoView({ inline: "nearest", block: "nearest" })
    syncEdges()
  }, [activeId, tabs.length])

  useEffect(() => {
    const node = rail.current
    if (!node) return
    const onWheel = (event: WheelEvent) => {
      if (node.scrollWidth <= node.clientWidth) return
      if (Math.abs(event.deltaY) <= Math.abs(event.deltaX)) return
      event.preventDefault()
      node.scrollLeft += event.deltaY
      syncEdges()
    }
    node.addEventListener("wheel", onWheel, { passive: false })
    return () => node.removeEventListener("wheel", onWheel)
  }, [tabs.length])

  if (!tabs.length) return null

  const menuIndex = menu ? tabs.findIndex((tab) => tab.id === menu.id) : -1
  const hasOthers = tabs.length > 1
  const hasRight = menuIndex >= 0 && menuIndex < tabs.length - 1
  const hasSaved = tabs.some((tab) => !dirty[tab.id])

  return (
    <div className="tabstrip">
      <div className={`tabs-shell${edges.left ? " has-left" : ""}${edges.right ? " has-right" : ""}`}>
        {edges.left ? (
          <button
            aria-label={t("scrollTabsLeft")}
            className="tabs-scroll tabs-scroll-left"
            onClick={() => scrollByPage(-1)}
            type="button"
          >
            <IconChevronLeft />
          </button>
        ) : null}
        <div className="tabs" onScroll={syncEdges} ref={rail}>
          {tabs.map((tab) => {
            const source = tab.path ?? tab.recoveredFrom ?? null
            const title = noteTitle(source, t("untitled"))
            const label =
              !tab.path && tab.recoveredFrom !== undefined ? `${t("recoveredDraft")} · ${title}` : title
            const tip = source && source !== title ? `${label}\n${source}` : label
            return (
              <div
                className={tab.id === activeId ? "tab is-active" : "tab"}
                data-tab-id={tab.id}
                key={tab.id}
                onContextMenu={(event) => {
                  event.preventDefault()
                  setMenu({ id: tab.id, anchor: anchorFromPoint(event.clientX, event.clientY) })
                }}
              >
                <TipButton
                  aria-current={tab.id === activeId ? "page" : undefined}
                  aria-label={label}
                  className="tab-name"
                  onClick={() => void activateTab(tab.id)}
                  placement="bottom"
                  tip={tip}
                >
                  {dirty[tab.id] ? <i /> : null}
                  <span>{label}</span>
                </TipButton>
                <TipButton className="tab-close" onClick={() => void closeTab(tab.id)} placement="bottom" tip={t("close")}>
                  ×
                </TipButton>
              </div>
            )
          })}
        </div>
        {edges.right ? (
          <button
            aria-label={t("scrollTabsRight")}
            className="tabs-scroll tabs-scroll-right"
            onClick={() => scrollByPage(1)}
            type="button"
          >
            <IconChevronRight />
          </button>
        ) : null}
      </div>
      <div className="tabstrip-actions">
        <IconTipButton onClick={newUntitled} placement="bottom" tip={t("newFile")}>
          <IconPlus />
        </IconTipButton>
      </div>
      {!toolbarVisible ? (
        <div className="tabstrip-right">
          <TipButton
            className={aiPanelOpen ? "is-on" : undefined}
            onClick={() => toggleAiPanel()}
            placement="bottom"
            tip={`${t("aiPanel")} (Ctrl+Shift+A)`}
          >
            AI
          </TipButton>
        </div>
      ) : null}

      {menu ? (
        <FloatingMenu anchor={menu.anchor} minWidth={176} onClose={() => setMenu(null)} prefer="below">
          <button
            onClick={() => {
              const id = menu.id
              setMenu(null)
              void closeTab(id)
            }}
            type="button"
          >
            {t("close")}
          </button>
          <button
            disabled={!hasOthers}
            onClick={() => {
              const id = menu.id
              setMenu(null)
              void closeOtherTabs(id)
            }}
            type="button"
          >
            {t("closeOthers")}
          </button>
          <button
            disabled={!hasRight}
            onClick={() => {
              const id = menu.id
              setMenu(null)
              void closeTabsToRight(id)
            }}
            type="button"
          >
            {t("closeToRight")}
          </button>
          <div className="menu-sep" />
          <button
            disabled={!hasSaved}
            onClick={() => {
              setMenu(null)
              void closeSavedTabs()
            }}
            type="button"
          >
            {t("closeSaved")}
          </button>
          <button
            onClick={() => {
              setMenu(null)
              void closeAllTabs()
            }}
            type="button"
          >
            {t("closeAll")}
          </button>
        </FloatingMenu>
      ) : null}
    </div>
  )
}

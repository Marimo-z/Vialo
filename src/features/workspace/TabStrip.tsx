import { useShortcut } from "../../app/keybindings"
import { linkForClipboard } from "../editor/imageDrag"
import { FileIcon } from "../../shared/ui/FileIcon"
import { GUIDE_ID } from "../../app/guide"
import { useEffect, useLayoutEffect, useRef, useState } from "react"
import { t } from "../../shared/i18n"
import { noteTitle, workspacePath } from "../../shared/lib/paths"
import { anchorFromPoint, type MenuAnchor } from "../../shared/lib/placeMenu"
import { tabOverflowState } from "../../shared/lib/tabOverflow"
import { aiPanelShortcut, sidebarShortcut } from "../../shared/lib/panelShortcuts"
import { toggleAiPanel, toggleSidebar } from "../settings/prefs"
import { sidebarHidden, useWorkspace } from "./store"
import {
  activateTab,
  closeAllTabs,
  closeOtherTabs,
  closeSavedTabs,
  closeTab,
  closeTabsToRight,
  closeTabsToLeft,
  copyPath,
  newUntitled,
} from "./workspace"
import { FloatingMenu } from "../../shared/ui/FloatingMenu"
import { IconClose, IconChevronLeft, IconChevronRight, IconPlus } from "../../shared/ui/icons"
import { IconTipButton, TipButton } from "../../shared/ui/Tip"

function PanelIcon({ open }: { open: boolean }) {
  return (
    <svg aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.5" viewBox="0 0 16 16">
      <rect x="1.75" y="2.5" width="12.5" height="11" rx="1.5" />
      <path d="M5.75 2.5v11" />
      {open && <path fill="currentColor" stroke="none" d="M2.25 3h3.5v10h-3.5z" />}
    </svg>
  )
}

type TabMenu = { id: string; anchor: MenuAnchor }

export function TabStrip() {
  const shortcutText = useShortcut()
  const tip = (label: string, key: string) => [label, shortcutText(key)].filter(Boolean).join(" · ")
  const tabs = useWorkspace((state) => state.tabs)
  const activeId = useWorkspace((state) => state.activeId)
  const dirty = useWorkspace((state) => state.dirty)
  const collapsed = useWorkspace(sidebarHidden)
  const aiPanelOpen = useWorkspace((state) => state.aiPanelOpen)
  const [menu, setMenu] = useState<TabMenu | null>(null)
  const [edges, setEdges] = useState({ left: false, right: false })
  const rail = useRef<HTMLDivElement>(null)
  const drag = useRef<{ id: string; pointer: number; x: number; moved: boolean } | null>(null)
  const suppressClick = useRef(false)

  function moveTab(id: string, x: number) {
    const node = rail.current
    if (!node) return
    const { tabs, setTabs } = useWorkspace.getState()
    const from = tabs.findIndex(tab => tab.id === id)
    if (from < 0) return
    const bounds = node.getBoundingClientRect()
    if (x < bounds.left + 16) node.scrollLeft -= 16
    if (x > bounds.right - 16) node.scrollLeft += 16
    const others = [...node.querySelectorAll<HTMLElement>("[data-tab-id]")].filter(el => el.dataset.tabId !== id)
    const to = others.filter(el => {
      const rect = el.getBoundingClientRect()
      return x > rect.left + rect.width / 2
    }).length
    if (from === to) return
    const next = tabs.slice()
    next.splice(to, 0, ...next.splice(from, 1))
    setTabs(next)
  }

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
  }, [tabs.length])

  useLayoutEffect(() => {
    const node = rail.current
    if (!node || !activeId) return
    const active = node.querySelector<HTMLElement>(`.tab[data-tab-id="${CSS.escape(activeId)}"]`)
    active?.scrollIntoView({ inline: "nearest", block: "nearest" })
    syncEdges()
  }, [activeId, tabs.length, collapsed, aiPanelOpen])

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

  const menuIndex = menu ? tabs.findIndex((tab) => tab.id === menu.id) : -1
  const root = useWorkspace(state => state.root)
  const menuPath = tabs[menuIndex]?.path
  const relative = workspacePath(root, menuPath)
  const dotSlash = useWorkspace(state => state.imageDotSlash)
  const link = menuPath && linkForClipboard(tabs.find(tab => tab.id === activeId)?.path, menuPath, dotSlash)
  const hasOthers = tabs.length > 1
  const hasRight = menuIndex >= 0 && menuIndex < tabs.length - 1
  const hasSaved = tabs.some((tab) => !dirty[tab.id])

  return (
    <div className="tabstrip">
      <TipButton className="panel-toggle panel-toggle-left" aria-pressed={!collapsed}
        aria-label={t("sidebar")} tip={tip(t("sidebar"), sidebarShortcut)} placement="bottom"
        onMouseDown={event => { if (event.button === 0) event.preventDefault() }} onClick={toggleSidebar}>
        <PanelIcon open={!collapsed} />
      </TipButton>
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
        <div className="tabs" onScroll={syncEdges} ref={rail}
          onDoubleClick={event => {
            if (event.target === event.currentTarget && event.button === 0) newUntitled()
          }}
          onPointerDown={event => {
            drag.current = null
            suppressClick.current = false
            if (event.button !== 0 || !event.isPrimary || !(event.target instanceof Element)) return
            const id = event.target.closest(".tab-name")?.closest<HTMLElement>("[data-tab-id]")?.dataset.tabId
            if (id) drag.current = { id, pointer: event.pointerId, x: event.clientX, moved: false }
          }}
          onPointerMove={event => {
            const start = drag.current
            if (!start || start.pointer !== event.pointerId || !(event.buttons & 1)) return
            if (!start.moved && Math.abs(start.x - event.clientX) < 5) return
            if (!start.moved) event.currentTarget.setPointerCapture(event.pointerId)
            start.moved = true
            suppressClick.current = true
            moveTab(start.id, event.clientX)
          }}
          onPointerUp={() => { drag.current = null }}
          onPointerCancel={() => { drag.current = null }}
          onLostPointerCapture={() => { drag.current = null }}
          onClickCapture={event => {
            if (suppressClick.current && event.detail > 0) event.stopPropagation()
          }}
        >
          {tabs.map((tab) => {
            const source = tab.path ?? tab.recoveredFrom ?? null
            const title = tab.id === GUIDE_ID ? t("markdownGuide") : noteTitle(source, t("untitled"))
            const label =
              !tab.path && tab.recoveredFrom !== undefined ? `${t("recoveredDraft")} · ${title}` : title
            const tip = source && source !== title ? `${label}\n${source}` : label
            return (
              <div
                className={tab.id === activeId ? "tab is-active" : "tab"}
                data-tab-id={tab.id}
                onMouseDown={event => {
                  if (event.button === 1) event.preventDefault()
                }}
                onAuxClick={event => {
                  if (event.button !== 1) return
                  event.preventDefault()
                  void closeTab(tab.id)
                }}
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
                  {source && <FileIcon path={source} />}
                  <span>{label}</span>
                </TipButton>
                <TipButton className="tab-close" onClick={() => void closeTab(tab.id)} placement="bottom" tip={t("close")}>
                  <IconClose width={16} height={16} />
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
      <TipButton className="panel-toggle panel-toggle-right" aria-pressed={aiPanelOpen}
        aria-label={t("aiPanel")} tip={tip(t("aiPanel"), aiPanelShortcut)} placement="bottom"
        onMouseDown={event => { if (event.button === 0) event.preventDefault() }} onClick={toggleAiPanel}>
        AI
      </TipButton>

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
          {menuPath && (
            <button onClick={() => {
              setMenu(null)
              void copyPath(menuPath)
            }} type="button">{t("copyPath")}</button>
          )}
          {relative && <button type="button" onClick={() => {
            setMenu(null)
            void copyPath(relative)
          }}>{t("copyRelativePath")}</button>}
          {link && <button type="button" onClick={() => {
            setMenu(null)
            void copyPath(link, t("aiCopied"))
          }}>{t("copyMarkdownLink")}</button>}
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
          <button type="button" disabled={menuIndex <= 0} onClick={() => {
            setMenu(null)
            void closeTabsToLeft(menu.id)
          }}>{t("closeToLeft")}</button>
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

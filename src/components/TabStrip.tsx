import { useState } from "react"
import { t } from "../i18n"
import { noteTitle } from "../lib/paths"
import { anchorFromPoint, type MenuAnchor } from "../lib/placeMenu"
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
import { IconPlus } from "./icons"
import { IconTipButton, TipButton } from "./Tip"

type TabMenu = { id: string; anchor: MenuAnchor }

export function TabStrip() {
  const tabs = useWorkspace((state) => state.tabs)
  const activeId = useWorkspace((state) => state.activeId)
  const dirty = useWorkspace((state) => state.dirty)
  const toolbarVisible = useWorkspace((state) => state.toolbarVisible)
  const aiPanelOpen = useWorkspace((state) => state.aiPanelOpen)
  const [menu, setMenu] = useState<TabMenu | null>(null)
  if (!tabs.length) return null

  const menuIndex = menu ? tabs.findIndex((tab) => tab.id === menu.id) : -1
  const hasOthers = tabs.length > 1
  const hasRight = menuIndex >= 0 && menuIndex < tabs.length - 1
  const hasSaved = tabs.some((tab) => !dirty[tab.id])

  return (
    <div className="tabstrip">
      <div className="tabs">
        {tabs.map((tab) => (
          <div
            className={tab.id === activeId ? "tab is-active" : "tab"}
            key={tab.id}
            onContextMenu={(event) => {
              event.preventDefault()
              setMenu({ id: tab.id, anchor: anchorFromPoint(event.clientX, event.clientY) })
            }}
          >
            <button aria-current={tab.id === activeId ? "page" : undefined} className="tab-name" onClick={() => void activateTab(tab.id)} title={tab.path ?? tab.recoveredFrom ?? undefined} type="button">
              {dirty[tab.id] ? <i /> : null}
              <span>
                {!tab.path && tab.recoveredFrom !== undefined ? `${t("recoveredDraft")} · ` : ""}
                {noteTitle(tab.path ?? tab.recoveredFrom ?? null, t("untitled"))}
              </span>
            </button>
            <TipButton className="tab-close" onClick={() => void closeTab(tab.id)} placement="bottom" tip={t("close")}>
              ×
            </TipButton>
          </div>
        ))}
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
import { t } from "../i18n"
import { noteTitle } from "../lib/paths"
import { toggleAiPanel } from "../prefs"
import { useWorkspace } from "../store"
import { activateTab, closeTab, newUntitled } from "../workspace"
import { IconPlus } from "./icons"
import { IconTipButton, TipButton } from "./Tip"

export function TabStrip() {
  const tabs = useWorkspace((state) => state.tabs)
  const activeId = useWorkspace((state) => state.activeId)
  const dirty = useWorkspace((state) => state.dirty)
  const toolbarVisible = useWorkspace((state) => state.toolbarVisible)
  const aiPanelOpen = useWorkspace((state) => state.aiPanelOpen)
  if (!tabs.length) return null

  return (
    <div className="tabstrip">
      <div className="tabs">
        {tabs.map((tab) => (
          <div className={tab.id === activeId ? "tab is-active" : "tab"} key={tab.id}>
            <button className="tab-name" onClick={() => void activateTab(tab.id)} type="button">
              {dirty[tab.id] ? <i /> : null}
              {noteTitle(tab.path, t("untitled"))}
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
    </div>
  )
}

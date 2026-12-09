import { t } from "../i18n"
import { noteTitle } from "../lib/paths"
import { useWorkspace } from "../store"
import { activateTab, closeTab, newUntitled } from "../workspace"

export function TabStrip() {
  const tabs = useWorkspace((state) => state.tabs)
  const activeId = useWorkspace((state) => state.activeId)
  const dirty = useWorkspace((state) => state.dirty)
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
            <button className="tab-close" onClick={() => void closeTab(tab.id)} title={t("close")} type="button">
              ×
            </button>
          </div>
        ))}
        <button className="icon-button" onClick={newUntitled} title={t("newFile")} type="button">
          +
        </button>
      </div>
    </div>
  )
}

import { documents } from "../../shared/docs"
import { t } from "../../shared/i18n"
import { askDialog, useWorkspace } from "./store"

function dirtyTabs() {
  return useWorkspace.getState().tabs.filter(tab => documents.isDirty(tab.id))
}

// A decision applies only to the versions listed in the prompt. Saving a tab
// removes it from the dirty set; new edits require a fresh decision.
export function captureQuitPlan() {
  const dirty = dirtyTabs()
  const snapshots = new Map(dirty.map(tab => {
    const { text, lineEnding } = documents.get(tab.id)!
    return [tab.id, { text, lineEnding, path: tab.path }] as const
  }))

  function matches(id: string, path = useWorkspace.getState().tabs.find(tab => tab.id === id)?.path) {
    const snapshot = snapshots.get(id)
    const doc = documents.get(id)
    return !!snapshot && !!doc && snapshot.path === path &&
      snapshot.text === doc.text && snapshot.lineEnding === doc.lineEnding
  }

  function confirm() {
    const drafts = dirty.every(tab => !tab.path)
    const names = dirty.map(tab => {
      if (tab.path) return tab.path
      const preview = snapshots.get(tab.id)!.text.trimStart().slice(0, 48).split("\n", 1)[0].trimEnd()
      return [tab.recoveredFrom ?? t("untitled"), preview].filter(Boolean).join(" · ")
    })
    return askDialog({
      title: t("quitTitle"),
      body: (drafts ? t("quitDraftBody") : t("unsavedConfirmBody")) + "\n\n" + names.join("\n"),
      actions: [
        { id: "cancel", label: t("cancel"), tone: "ghost" },
        { id: "discard", label: dirty.length > 1 ? t("discardAll") : t("discard"), tone: "danger" },
        ...(drafts ? [{ id: "keep", label: t("keepDraftAndQuit"), tone: "secondary" as const }] : []),
        { id: "save", label: dirty.length > 1 ? t("saveAll") : t("save"), tone: "primary" },
      ],
    })
  }

  return {
    ids: [...snapshots.keys()],
    confirm,
    matches,
    unchanged: () => dirtyTabs().every(tab => matches(tab.id, tab.path)),
  }
}

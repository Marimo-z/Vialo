import { useEffect, useMemo, useState } from "react"
import { api, type Space } from "../../shared/api"
import { TipButton } from "../../shared/ui/Tip"
import { t } from "../../shared/i18n"
import { baseName, parentDir, pathStartsWith, samePath } from "../../shared/lib/paths"
import { indexNotes } from "../knowledge/knowledge"
import { askDialog, useWorkspace } from "../workspace/store"
import { emptySpace, explain, openBacklink, openPath, openRecent, revealInTree, saveSpace, spaceFor, relocateWorkspace } from "../workspace/workspace"

export function ownerOf(spaces: Space[], path: string) {
  return spaces.filter(s => s.pinned && !samePath(path, s.root) && pathStartsWith(path, s.root))
    .sort((a,b) => a.root.length - b.root.length)[0]
}

const symbols = {
  close: "M5 5l10 10M15 5 5 15",
  folder: "M2 4h5l2 2h9v10H2z",
  child: "M4 3v9h12m-4-4 4 4-4 4",
  pin: "M11 2l7 7-2.8.1-4.3 4.3L10 18 2 10l4.6-.9 4.3-4.3zM6 14l-4 4",
  open: "M2 15V4h5l2 2h8v3M2 16l3-7h14l-3 7z",
  new: "M11 17H4V3h8l4 4v3M11 3v5h5m-1 4v6m-3-3h6",
  search: "M15 9a6 6 0 1 1-12 0 6 6 0 1 1 12 0Zm-2 4 5 5",
  reveal: "M10 4H3v13h13v-7M9 11l8-8m-6 0h6v6",
  locate: "M16 10a6 6 0 1 1-12 0 6 6 0 1 1 12 0Zm-6-8v4m0 8v4M2 10h4m8 0h4M10 10h.01",
  check: "m4 10 4 4 8-9",
}

export function PanelIcon({name}: { name: keyof typeof symbols }) {
  return <svg viewBox="0 0 20 20" width="16" height="16" aria-hidden="true" fill="none"
    stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
    <path d={symbols[name]} />
  </svg>
}

export function WorkspaceItems({ root, saved, close, recent = [] }: {
  root: string | null; saved: string[]; close: () => void; recent?: string[]
}) {
  const spaces = useWorkspace(state => state.spaces)
  const { pinned, groups } = useMemo(() => {
    const pinned = spaces.filter(s => s.pinned)
    const groups = new Map<Space, Space[]>()
    for (const item of pinned) {
      const parent = ownerOf(pinned, item.root) ?? item
      if (!groups.has(parent)) groups.set(parent, [])
      if (parent !== item) groups.get(parent)!.push(item)
    }
    return { pinned, groups }
  }, [spaces])
  const unlisted = root && !spaceFor(root)?.pinned && !recent.some(path => samePath(path,root))
  const paths = [...pinned.map(s => s.root), ...recent, ...(unlisted ? [root] : [])]
  const [offline,setOffline] = useState<string[]>([])
  useEffect(() => {
    if (!pinned.length) return
    let stale = false
    void api.offlineSpaces().then(paths => { if (!stale) setOffline(paths) }).catch(() => {})
    return () => { stale = true }
  },[pinned])
  const [pending, setPending] = useState(false)
  const [legacy, showLegacy] = useState(false)
  const report = (e: unknown) => useWorkspace.getState().setToast(explain(e))
  async function visit(space: Space) {
    const owner = space.pinned ? ownerOf(spaces, space.root) ?? space : space
    close()
    if (offline.includes(owner.root) && (await api.offlineSpaces()).includes(owner.root)) {
      const next = await api.pickFolder(t("locateSpace"))
      if (!next || samePath(next,owner.root)) return
      const choice = await askDialog({ title:t("confirmRelocate"), body:owner.root+"\n→ "+next,
        actions:[{id:"cancel",label:t("cancel"),tone:"ghost"},{id:"ok",label:t("confirm"),tone:"primary"}] })
      if (choice.action === "ok") await relocateWorkspace(owner.root,next)
      return
    }
    if (!root || !samePath(root, owner.root)) await openRecent(owner.root)
    if (useWorkspace.getState().root !== owner.root) return
    if (owner !== space) {
      useWorkspace.setState({ filesView: "tree", sidebarMode: "files" })
      await revealInTree(space.root, () => false)
      requestAnimationFrame(() => {
        const row = Array.from(document.querySelectorAll<HTMLElement>("[data-path]")).find(el => el.dataset.path === space.root)
        row?.scrollIntoView({ block: "center" })
        row?.focus()
      })
    }
  }
  async function pin(space: Space) {
    const children = pinned.filter(s => pathStartsWith(s.root, space.root) && s.id !== space.id)
    if (!space.pinned && children.length) {
      const answer = await askDialog({ title: t("pinShortcut"), body: children.map(s => s.root).join("\n"),
        actions: [{ id:"cancel",label:t("cancel"),tone:"ghost" }, { id:"ok",label:t("confirm"),tone:"primary" }] })
      if (answer.action !== "ok") return
    }
    const element = document.activeElement
    const panel = element?.closest(".folder-choices")
    setPending(true)
    try {
      await saveSpace({ ...(space.id ? space : emptySpace(space.root)), pinned: !space.pinned })
    } finally {
      setPending(false)
      if (panel) requestAnimationFrame(() => {
        if (!panel.isConnected || document.activeElement !== document.body) return
        const buttons = Array.from(panel.querySelectorAll<HTMLButtonElement>(".folder-recent"))
        const next = buttons.find(node => node.dataset.tip === space.root)
        const focus = next ?? buttons[0]
        focus?.focus()
      })
    }
  }
  function row(space: Space, child = false) {
    const current = !!root && samePath(root,space.root)
    const missing = space.pinned && offline.includes(space.root)
    const label = baseName(space.root) || space.root
    const duplicate = paths.some(path => !samePath(path,space.root) && baseName(path) === label)
    const tip = space.pinned ? t("unpinSpace") : ownerOf(spaces,space.root) ? t("pinShortcut")
      : current ? t("pinSpace") : t("pinFolder")
    return <div key={space.root} className="space-row" data-current={current || undefined} data-child={child || undefined}>
      <button type="button" className="folder-recent" data-offline={missing || undefined} data-tip={missing ? t("locateSpace")+" · "+space.root : space.root} aria-current={current ? "location" : undefined}
        onClick={() => void visit(space).catch(report)}>
        <PanelIcon name={child ? "child" : "folder"} />
        <span>{label}{missing ? <small>{t("offlineSpace")} · {t("locateSpace")}</small> : duplicate && <small>{parentDir(space.root)}</small>}</span>
        {current && <PanelIcon name="check" />}
      </button>
      <TipButton tip={tip} className="space-pin" aria-label={tip + " · " + label} aria-pressed={space.pinned}
        disabled={pending} onClick={() => void pin(space).catch(report)}><PanelIcon name="pin" /></TipButton>
    </div>
  }
  const recentRow = (path:string) => row(spaceFor(path) ?? { id:"",root:path,pinned:false,tabs:[],active:null })
  return <>
    {unlisted && recentRow(root)}
    {pinned.length > 0 && <div className="menu-label">{t("spacesTitle")}</div>}
    {Array.from(groups, ([parent, children]) => <div key={parent.id}>
      {row(parent)}
      {children.map(s => row(s,true))}
    </div>)}
    {recent.length > 0 && <div className="menu-label">{t("recentFolders")}</div>}
    {recent.map(recentRow)}
    {!!saved.length && <button type="button" aria-expanded={legacy} onClick={() => showLegacy(!legacy)}>{t("oldFavorites")} ({saved.length})</button>}
    {legacy && saved.map(path => <button type="button" key={path} data-tip={path} onClick={() => { close(); void openPath(path) }}>{baseName(path)}</button>)}
  </>
}

export function Backlinks({root,path,close}:{root:string;path:string;close:()=>void}) {
  const [rows,setRows] = useState<string[]>()
  const [failed,setFailed] = useState(false)
  useEffect(() => {
    let stale = false
    void indexNotes(root, () => stale).then(({notes,skipped}) => {
      if (stale) return
      setFailed(!!skipped.length)
      setRows(notes.filter(note => !samePath(note.path,path) && note.targets.some(p => samePath(p,path))).map(note => note.path))
    }).catch(() => { if (!stale) setFailed(true) })
    return () => { stale = true }
  },[root,path])
  return <section className="space-links" onKeyDown={e => { if (e.key === "Escape") close() }}>
    <div className="space-row"><strong data-tip={path}>{t("backlinkList")} · {baseName(path)}</strong>
      <TipButton tip={t("close")} type="button" aria-label={t("close")} onClick={close}>
        <PanelIcon name="close" />
      </TipButton></div>
    {failed && <div role="status">{t("indexFailed")}</div>}
    {!rows && !failed ? "…" : rows?.length === 0 ? t("emptyBacklinks") : rows?.map(file =>
      <button key={file} data-tip={file} onClick={() => openBacklink(file,path)}>{baseName(file)}</button>)}
  </section>
}

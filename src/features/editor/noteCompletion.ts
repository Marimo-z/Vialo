import { autocompletion } from "@codemirror/autocomplete"
import { collectMarkdownFiles, markdownLink } from "../knowledge/knowledge"
import { useWorkspace } from "../workspace/store"
import { noteTitle, pathStartsWith, samePath } from "../../shared/lib/paths"
import { inCode } from "./writing"

export const noteCompletion = autocompletion({
  activateOnTypingDelay: 100,
  override: [async ctx => {
    const match = ctx.matchBefore(/\[\[[^\]\n[]*$/)
    if (!match || ctx.state.readOnly || inCode(ctx.state,ctx.pos)) return null
    const {root,tabs,activeId} = useWorkspace.getState()
    const source = tabs.find(t => t.id === activeId)?.path
    if (!root || !source || !pathStartsWith(source,root)) return null
    const files = await collectMarkdownFiles(root).catch(() => [])
    if (ctx.aborted || useWorkspace.getState().activeId !== activeId) return null
    return {from:match.from+2, options:files.filter(f => !samePath(source,f.path)).map(f => ({
      label: noteTitle(f.path,""), detail: f.path.slice(root.length+1),
      apply(view, _completion, from, to) {
        const insert = markdownLink(source,f.path)
        const extra = view.state.sliceDoc(to,to+2).match(/^\]{1,2}/)?.[0].length ?? 0
        view.dispatch({changes:{from:from-2,to:to+extra,insert},selection:{anchor:from-2+insert.length},userEvent:"input.complete"})
      },
    }))}
  }],
})

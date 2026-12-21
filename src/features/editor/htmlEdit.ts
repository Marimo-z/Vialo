import { StateEffect, StateField } from "@codemirror/state"

export type HtmlEdit = { from: number; to: number }

export const htmlEditEffect = StateEffect.define<HtmlEdit | null>()

/** Which HTML block is open as editable source (Typora-style click-to-edit). */
export const htmlEditField = StateField.define<HtmlEdit | null>({
  create: () => null,
  update(value, transaction) {
    for (const effect of transaction.effects) {
      if (effect.is(htmlEditEffect)) return effect.value
    }
    if (transaction.reconfigured) return null
    if (!value) return null
    let from = value.from
    let to = value.to
    if (transaction.docChanged) {
      from = transaction.changes.mapPos(from, -1)
      to = transaction.changes.mapPos(to, 1)
      if (to <= from) return null
    }
    if (transaction.selection) {
      // Keep source mounted while dragging beyond the block.
      const { anchor } = transaction.newSelection.main
      if (anchor < from || anchor > to) return null
    }
    return from === value.from && to === value.to ? value : { from, to }
  },
})

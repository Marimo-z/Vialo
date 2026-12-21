import { EditorView, ViewPlugin, type ViewUpdate } from "@codemirror/view"
import { t } from "../../shared/i18n"
import { canTableAction, findTableAt, tableAction, type MdTable } from "./tableOps"

type Box = { top: number; left: number; width: number; height: number }

function measureTable(view: EditorView, table: MdTable): Box | null {
  const scroll = view.scrollDOM.getBoundingClientRect()
  const content = view.contentDOM.getBoundingClientRect()
  const style = getComputedStyle(view.contentDOM)
  const padLeft = Number.parseFloat(style.paddingLeft) || 0
  const padRight = Number.parseFloat(style.paddingRight) || 0
  const left = content.left - scroll.left + view.scrollDOM.scrollLeft + padLeft
  const width = Math.max(0, content.width - padLeft - padRight)

  // Match by data-table-from — domAtPos + querySelector can resolve to the first wrap
  // when several tables are replaced by block widgets.
  const widget = view.contentDOM.querySelector(`.vp-table-wrap[data-table-from="${table.from}"]`)
  if (widget instanceof HTMLElement) {
    // Anchor to the <table>, not the padded wrap — otherwise the bar floats above the padding gap.
    const grid = widget.querySelector("table")
    const box = (grid instanceof HTMLElement ? grid : widget).getBoundingClientRect()
    if (box.height > 0) {
      return {
        top: box.top - scroll.top + view.scrollDOM.scrollTop,
        left,
        width,
        height: Math.max(40, box.height),
      }
    }
  }

  const start = view.coordsAtPos(table.from)
  const end = view.coordsAtPos(table.to)
  if (!start || !end) return null
  const top = start.top - scroll.top + view.scrollDOM.scrollTop - 10
  const bottom = end.bottom - scroll.top + view.scrollDOM.scrollTop + 10
  return { top, left, width, height: Math.max(40, bottom - top) }
}

function icon(paths: string): string {
  return `<svg aria-hidden="true" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.5" viewBox="0 0 16 16">${paths}</svg>`
}

function tip(label: string): string {
  return label.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;")
}

class TableToolbarHost {
  readonly root: HTMLDivElement
  readonly bar: HTMLDivElement

  constructor(readonly view: EditorView) {
    this.root = document.createElement("div")
    this.root.className = "vp-table-chrome"
    this.root.style.display = "none"

    this.bar = document.createElement("div")
    this.bar.className = "vp-table-bar"

    this.root.append(this.bar)
    view.scrollDOM.appendChild(this.root)

    this.root.addEventListener("mousedown", (event) => {
      event.preventDefault()
    })
    this.root.addEventListener("click", (event) => {
      const target = event.target
      if (!(target instanceof Element)) return
      const button = target.closest("button[data-table-action]")
      if (!(button instanceof HTMLButtonElement)) return
      const action = button.dataset.tableAction
      if (!action) return
      tableAction(this.view, action as Parameters<typeof tableAction>[1])
      this.schedule()
    })

    this.renderChrome()
    this.schedule()
  }

  update(update: ViewUpdate) {
    if (update.docChanged || update.selectionSet || update.geometryChanged || update.viewportChanged) {
      this.schedule()
    }
  }

  destroy() {
    this.root.remove()
  }

  private schedule() {
    this.view.requestMeasure({
      read: (view) => {
        if (view.state.readOnly) return null
        const selection = view.state.selection.main
        const table = findTableAt(view.state.doc, selection.head)
        if (!table) return null
        if (!selection.empty && (selection.from < table.from || selection.to > table.to)) return null
        const box = measureTable(view, table)
        if (!box) return null
        return { table, box }
      },
      write: (measure) => {
        if (!measure) {
          this.root.style.display = "none"
          return
        }
        this.root.style.display = "block"
        this.root.style.left = `${measure.box.left}px`
        this.root.style.top = `${measure.box.top}px`
        this.root.style.width = `${measure.box.width}px`
        this.root.style.height = `${measure.box.height}px`
        this.syncAlignState(measure.table)
        for (const button of this.bar.querySelectorAll<HTMLButtonElement>("[data-table-action]")) {
          button.disabled = !canTableAction(measure.table, button.dataset.tableAction!)
        }
      },
    })
  }

  private syncAlignState(table: MdTable) {
    const align = table.aligns[table.col] ?? "none"
    for (const button of this.bar.querySelectorAll<HTMLButtonElement>("[data-align]")) {
      button.classList.toggle("is-on", button.dataset.align === align)
    }
  }

  private renderChrome() {
    this.bar.innerHTML = `
      <button type="button" data-table-action="alignLeft" data-align="left" data-tip="${tip(t("tableAlignLeft"))}">${icon('<path d="M2.5 4h11M2.5 8h7M2.5 12h9"/>')}</button>
      <button type="button" data-table-action="alignCenter" data-align="center" data-tip="${tip(t("tableAlignCenter"))}">${icon('<path d="M2.5 4h11M4.5 8h7M3.5 12h9"/>')}</button>
      <button type="button" data-table-action="alignRight" data-align="right" data-tip="${tip(t("tableAlignRight"))}">${icon('<path d="M2.5 4h11M6.5 8h7M4.5 12h9"/>')}</button>
      <span class="vp-table-bar-sep"></span>
      <button type="button" data-table-action="rowAbove" data-tip="${tip(t("tableRowAbove"))}">${icon('<path d="M2.5 8.5h11v4H2.5zM2.5 6h11M8 6V2.5M6.2 3.8L8 2.5l1.8 1.3"/>')}</button>
      <button type="button" data-table-action="rowBelow" data-tip="${tip(t("tableRowBelow"))}">${icon('<path d="M2.5 3.5h11v4H2.5zM2.5 10h11M8 10v3.5M6.2 12.2L8 13.5l1.8-1.3"/>')}</button>
      <button type="button" data-table-action="colLeft" data-tip="${tip(t("tableColLeft"))}">${icon('<path d="M8.5 2.5h4v11h-4zM6 2.5v11M6 8H2.5M3.8 6.2L2.5 8l1.3 1.8"/>')}</button>
      <button type="button" data-table-action="colRight" data-tip="${tip(t("tableColRight"))}">${icon('<path d="M3.5 2.5h4v11h-4zM10 2.5v11M10 8h3.5M12.2 6.2L13.5 8l-1.3 1.8"/>')}</button>
      <span class="vp-table-bar-sep"></span>
      <button type="button" data-table-action="rowUp" data-tip="${tip(t("tableRowUp"))}">${icon('<path d="M8 12.5V3.5M5 6.5l3-3 3 3"/>')}</button>
      <button type="button" data-table-action="rowDown" data-tip="${tip(t("tableRowDown"))}">${icon('<path d="M8 3.5v9M5 9.5l3 3 3-3"/>')}</button>
      <button type="button" data-table-action="colLeftMove" data-tip="${tip(t("tableColMoveLeft"))}">${icon('<path d="M12.5 8H3.5M6.5 5l-3 3 3 3"/>')}</button>
      <button type="button" data-table-action="colRightMove" data-tip="${tip(t("tableColMoveRight"))}">${icon('<path d="M3.5 8h9M9.5 5l3 3-3 3"/>')}</button>
      <span class="vp-table-bar-sep"></span>
      <button type="button" data-table-action="delRow" data-tip="${tip(t("tableDelRow"))}">${icon('<path d="M2.5 3.5h11v4H2.5zM4 11.5h8"/>')}</button>
      <button type="button" data-table-action="delCol" data-tip="${tip(t("tableDelCol"))}">${icon('<path d="M3.5 2.5h4v11h-4zM10.5 4.5v7"/>')}</button>
      <button type="button" data-table-action="copy" data-tip="${tip(t("tableCopy"))}">${icon('<path d="M5.5 5.5h7v8h-7zM3.5 10.5v-7h7"/>')}</button>
      <button type="button" data-table-action="format" data-tip="${tip(t("tableFormat"))}">${icon('<path d="M2.5 3.5h11v9H2.5z"/><path d="M2.5 6.5h11M6.5 3.5v9"/>')}</button>
      <button type="button" data-table-action="delete" class="is-danger" data-tip="${tip(t("tableDelete"))}">${icon('<path d="M3.5 5h9M6 5V3.5h4V5M5 5.5l.6 7h4.8l.6-7"/>')}</button>
    `
  }
}

export const tableToolbar = ViewPlugin.fromClass(TableToolbarHost)

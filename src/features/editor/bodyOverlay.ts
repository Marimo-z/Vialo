import { currentLang, t } from "../../shared/i18n"

const labels = {
  row: [
    "点击添加一行，向下拖动可添加更多行",
    "Add a row or drag down for more",
    "點擊新增一列，向下拖動可新增更多列",
    "行を追加、下にドラッグして複数追加",
    "행 추가, 아래로 끌어 여러 행 추가",
  ],
  col: [
    "点击添加一列，向右拖动可添加更多列",
    "Add a column or drag right for more",
    "點擊新增一欄，向右拖動可新增更多欄",
    "列を追加、右にドラッグして複数追加",
    "열 추가, 오른쪽으로 끌어 여러 열 추가",
  ],
  block: ["块操作", "Block actions", "區塊操作", "ブロック操作", "블록 메뉴"],
  move: ["点击操作，拖动移动", "Click for actions, drag to move", "點擊操作，拖動移動", "クリックで操作、ドラッグで移動", "클릭하여 메뉴 열기, 끌어서 이동"],
  section: [
    "拖动整章，按住 Alt 只移动标题",
    "Move section · Alt for heading only",
    "拖動整章，按住 Alt 只移動標題",
    "章を移動・Alt で見出しのみ",
    "장 이동 · Alt로 제목만 이동",
  ],
  collapseSection: ["折叠本节", "Collapse section", "摺疊本節", "セクションを折りたたむ", "섹션 접기"],
  expandSection: ["展开本节", "Expand section", "展開本節", "セクションを展開", "섹션 펼치기"],
  expandBlock: ["展开内容", "Expand content", "展開內容", "内容を展開", "내용 펼치기"],
  fold: ["折叠 / 展开", "Fold / expand", "摺疊 / 展開", "折りたたみ / 展開", "접기 / 펼치기"],
  anchor: ["复制标题链接", "Copy heading link", "複製標題連結", "見出しリンクをコピー", "제목 링크 복사"],
  numbers: ["切换行号", "Toggle line numbers", "切換行號", "行番号の切り替え", "줄 번호 전환"],
  zoom: ["放大预览", "Enlarge preview", "放大預覽", "拡大表示", "확대 미리보기"],
  restore: ["恢复 Markdown", "Restore Markdown", "還原 Markdown", "Markdown に戻す", "Markdown 복원"],
  reset: ["原始尺寸", "Original size", "原始大小", "元のサイズ", "원본 크기"],
  unlink: ["取消链接", "Remove link", "移除連結", "リンクを解除", "링크 해제"],
  open: ["打开链接", "Open link", "開啟連結", "リンクを開く", "링크 열기"],
  resize: ["缩放图片", "Resize image", "縮放圖片", "画像サイズ変更", "이미지 크기 조정"],
  rows: ["行操作", "Row actions", "列操作", "行の操作", "행 작업"],
  cols: ["列操作", "Column actions", "欄操作", "列の操作", "열 작업"],
}
export function label(key: keyof typeof labels) {
  return labels[key][{ zh: 0, en: 1, "zh-TW": 2, ja: 3, ko: 4 }[currentLang()]]
}
export type Item = [string, () => void]
type Drag = (dx: number, dy: number, e: PointerEvent) => (() => void) | undefined
export const clamp = (n: number, max: number, min = 0) => Math.max(min, Math.min(n, max))

export function toolIcon(name: string) {
  const paths: Record<string, string> = {
    [t("tableFormat")]: "M3 4h18v16H3zM3 10h18M10 10v10",
    [t("tableRowAbove")]: "M3 13h18v7H3zM12 2v8M8 6h8",
    [t("tableRowBelow")]: "M3 4h18v7H3zM12 14v8M8 18h8",
    [t("tableColLeft")]: "M13 3h7v18h-7zM2 12h8M6 8v8",
    [t("tableColRight")]: "M4 3h7v18H4zM14 12h8M18 8v8",
    [t("tableColMoveLeft")]: "M20 12H4l6-6m-6 6 6 6",
    [t("tableColMoveRight")]: "M4 12h16l-6-6m6 6-6 6",
    [t("tableAlignLeft")]: "M3 5h18M3 12h12M3 19h18",
    [t("tableAlignCenter")]: "M3 5h18M6 12h12M3 19h18",
    [t("tableAlignRight")]: "M3 5h18M9 12h12M3 19h18",
    [label("numbers")]: "M9 3L5 21M19 3l-4 18M3 9h18M2 15h18",
    [t("replace")]: "M3 7h18l-4-4M21 17H3l4 4",
    [label("reset")]: "M3 10a9 9 0 1 1 2 8M3 4v6h6",
    [label("restore")]: "M2 5h20v14H2zM6 15V9l3 3 3-3v6M17 9v6m-2-2 2 2 2-2",
    ["SVG ↓"]: "M12 3v12l-5-5m5 5 5-5M4 17v4h16v-4",
    [t("sourceMode")]: "M7 6l-6 6 6 6M17 6l6 6-6 6M14 3l-4 18",
    [t("imageZoomOut")]: "M5 12h14",
    [t("imageZoomIn")]: "M5 12h14M12 5v14",
    [t("imageFit")]: "M3 9V4h5M16 4h5v5M21 15v5h-5M8 20H3v-5M7 9h10v6H7z",
    [t("close")]: "M6 6l12 12M18 6L6 18",
    [label("zoom")]: "M14 3h7v7M21 3l-7 7M10 21H3v-7M3 21l7-7",
    [label("block")]: "M4 12h.3M12 12h.3M20 12h.3",
    [t("turnInto")]: "M3 8a9 9 0 0 1 15-3l3 3m0-5v5h-5M21 16a9 9 0 0 1-15 3l-3-3m0 5v-5h5",
    [t("insertBelow")]: "M12 4v16M4 12h16",
    [t("copy")]: "M8 8h12v13H8zM15 5V3H3v13h2",
    [t("duplicate")]: "M7 7h14v14H7zM17 4V2H2v15h2M10 14h8m-4-4v8",
    [t("moveLineUp")]: "M12 20V5M5 12l7-7 7 7",
    [t("moveLineDown")]: "M12 4v15M5 12l7 7 7-7",
    [t("delete")]: "M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7m4-7v7",
    [label("anchor")]: "M10 13l4-4M9 7l3-3a5 5 0 0 1 7 7l-3 3M15 17l-3 3a5 5 0 0 1-7-7l3-3",
    [label("fold")]: "M5 3h14M5 21h14M8 7l4 4 4-4M8 17l4-4 4 4",
    [t("bulletList")]: "M3 5h1M3 12h1M3 19h1M9 5h12M9 12h12M9 19h12",
    [t("orderedList")]: "M3 3h1v6m-1 0h2M2 15q3-4 4 0l-4 5h4M10 6h11M10 17h11",
    [t("taskList")]: "M3 3h18v18H3zM7 12l3 3 7-7",
    [t("quote")]: "M4 7h6v6l-4 5M4 7v6h6M14 7h6v6l-4 5M14 7v6h6",
    [t("insertCodeBlock")]: "M6 7l-5 5 5 5M18 7l5 5-5 5M15 3L9 21",
    [t("alertBox")]: "M3 4h18v13H9l-5 4v-4H3zM12 7v4m0 3h.1",
  }
  paths[t("tableCopy")] = paths[t("copy")]
  paths[t("tableRowUp")] = paths[t("moveLineUp")]
  paths[t("tableRowDown")] = paths[t("moveLineDown")]
  for (const key of ["tableDelete", "tableDelRow", "tableDelCol"] as const) paths[t(key)] = paths[t("delete")]
  const ns = "http://www.w3.org/2000/svg"
  const svg = document.createElementNS(ns, "svg")
  svg.setAttribute("viewBox", "0 0 24 24")
  svg.setAttribute("aria-hidden", "true")
  const path = document.createElementNS(ns, "path")
  path.setAttribute("d", paths[name] ?? "M4 9V4h5M15 20h5v-5M4 4l16 16")
  if (name === label("block")) path.setAttribute("stroke-width", "3.4")
  svg.append(path)
  return svg
}

export class Overlay {
  root = document.createElement("div")
  menu?: HTMLElement
  drag?: { x: number; y: number; id: number; run: Drag; moved: boolean; commit?: () => void }
  mark = document.createElement("div")
  active?: HTMLElement
  constructor() {
    this.root.className = "body-tools"
    this.mark.className = "bt-mark"
    this.root.onmousedown = (e) => e.preventDefault()
    document.body.append(this.root)
  }
  reset() {
    this.active?.classList.remove("bt-selected")
    this.active = this.menu = this.drag = undefined
    this.root.replaceChildren()
  }
  showMark(x: number, y: number, width: number, height: number, text = "") {
    this.mark.textContent = text
    this.mark.classList.toggle("bt-count", !!text)
    if (text) return this.put(this.mark, x, y, width, height)
    // Unlike a tooltip, a geometric preview must stay anchored to the target.
    Object.assign(this.mark.style, { left: x + "px", top: y + "px", width: width + "px", height: height + "px" })
    if (!this.mark.isConnected) this.root.append(this.mark)
  }
  put(el: HTMLElement, x: number, y: number, w?: number, h?: number) {
    if (!el.isConnected) this.root.append(el)
    if (w) el.style.width = w + "px"
    if (h) el.style.height = h + "px"
    el.style.left = clamp(x, innerWidth - el.offsetWidth - 2, 2) + "px"
    el.style.top = clamp(y, innerHeight - el.offsetHeight - 2, 2) + "px"
    return el
  }
  button(icon: string, title: string, x: number, y: number, click: () => void, drag?: Drag, className = "", size?: { width: number; height: number }) {
    const b = document.createElement("button")
    b.type = "button"
    b.dataset.tip = title
    b.setAttribute("aria-label", title)
    b.textContent = icon
    b.onclick = (e) => {
      if (e.detail && b.dataset.dragged) return
      click()
    }
    b.onpointerdown = (e) => {
      delete b.dataset.dragged
      if (!drag || e.button !== 0) return
      if (e.isTrusted) b.setPointerCapture(e.pointerId)
      this.drag = { x: e.clientX, y: e.clientY, id: e.pointerId, run: drag, moved: false }
    }
    b.onlostpointercapture = () => {
      if (this.drag) this.reset()
    }
    if (drag) b.className = "bt-grab"
    if (className) b.classList.add(...className.split(" "))
    this.put(b, x, y, size?.width, size?.height)
    return b
  }
  move(e: PointerEvent) {
    const d = this.drag
    if (!d || e.pointerId !== d.id) return
    const dx = e.clientX - d.x,
      dy = e.clientY - d.y
    if (!d.moved && Math.hypot(dx, dy) <= 5) return
    d.moved = true
    if (e.target instanceof HTMLElement) delete e.target.dataset.tip
    if (e.target instanceof HTMLElement) e.target.dataset.dragged = "1"
    this.mark.remove()
    d.commit = d.run(dx, dy, e)
  }
  up(e: PointerEvent) {
    const d = this.drag
    if (!d || d.id !== e.pointerId) return
    this.drag = undefined
    if (d.moved) {
      this.reset()
      d.commit?.()
    }
  }
  popup(anchor: HTMLElement, items: Item[]) {
    this.menu?.remove()
    const box = (this.menu = document.createElement("div"))
    box.className = "bt-menu ctx-menu line-block-menu"
    box.role = "menu"
    box.tabIndex = -1
    box.setAttribute("aria-label", anchor.getAttribute("aria-label") ?? label("block"))
    for (const [name, run] of items) {
      const b = document.createElement("button")
      b.append(toolIcon(name), name)
      b.role = "menuitem"
      if ([t("delete"), t("tableDelete"), t("tableDelRow"), t("tableDelCol")].includes(name)) {
        const separator = document.createElement("div")
        separator.className = "ctx-sep"
        separator.role = "separator"
        box.append(separator)
        b.className = "bt-danger"
      }
      b.onclick = () => {
        this.reset()
        run()
      }
      box.append(b)
    }
    const toolbar = anchor.closest(".bt-media")
    const r = (toolbar ?? anchor).getBoundingClientRect()
    this.root.append(box)
    const below = innerHeight - r.bottom - 8
    const above = r.top - 8
    const up = below < box.offsetHeight && above > below
    box.style.maxHeight = Math.min(440, Math.max(above, below)) + "px"
    this.put(box, toolbar ? r.right - box.offsetWidth : r.left, up ? r.top - box.offsetHeight - 4 : r.bottom + 4)
    box.onkeydown = (e) => {
      if (!["Home", "End", "ArrowUp", "ArrowDown"].includes(e.key)) return
      e.preventDefault()
      const buttons = Array.from(box.querySelectorAll("button"))
      const index = buttons.indexOf(e.target as HTMLButtonElement)
      const next =
        e.key === "Home"
          ? 0
          : e.key === "End"
            ? buttons.length - 1
            : e.key === "ArrowUp"
              ? index <= 0
                ? buttons.length - 1
                : index - 1
              : (index + 1) % buttons.length
      buttons[next]?.focus()
    }
    box.focus({ preventScroll: true })
  }
}

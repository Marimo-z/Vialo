/** Lightweight fixed tip for non-React hosts (CodeMirror widgets, etc.). */

import { tipIsInstant, tipMarkHidden, placeBubble, tipShowDelayMs } from "./tipTiming"

let bubble: HTMLSpanElement | null = null
let active: Element | null = null
let delayTimer: number | null = null

function ensureBubble(): HTMLSpanElement {
  if (bubble) return bubble
  bubble = document.createElement("span")
  bubble.className = "tip-bubble tip-fixed tip-top"
  bubble.setAttribute("aria-hidden", "true")
  bubble.style.display = "none"
  document.body.appendChild(bubble)
  return bubble
}

function clearDelay() {
  if (delayTimer != null) {
    window.clearTimeout(delayTimer)
    delayTimer = null
  }
}

function hide() {
  clearDelay()
  if (active) tipMarkHidden()
  if (!bubble) return
  bubble.style.display = "none"
  active = null
}

function paint(host: Element, text: string) {
  const rect = host.getBoundingClientRect()
  const instant = tipIsInstant()
  const node = ensureBubble()
  node.textContent = text
  node.className = ["tip-bubble", "tip-fixed", "tip-top", instant ? "is-instant" : null].filter(Boolean).join(" ")
  node.style.display = "block"
  const pos = placeBubble(rect, "top", node.offsetWidth, node.offsetHeight)
  node.classList.toggle("tip-top", !pos.bottom)
  node.classList.toggle("tip-bottom", pos.bottom)
  node.style.left = pos.left + "px"
  node.style.top = pos.top + "px"
  node.style.setProperty("--tip-shift", pos.shiftX + "px")
  node.style.transform = pos.bottom ? "" : "translateY(-100%)"
  active = host
}

function show(host: Element, text: string) {
  clearDelay()
  const delay = tipShowDelayMs()
  if (delay <= 0) {
    paint(host, text)
    return
  }
  delayTimer = window.setTimeout(() => {
    delayTimer = null
    paint(host, text)
  }, delay)
}

function onMove(event: Event) {
  if (event instanceof MouseEvent && event.buttons) return
  const target = event.target
  if (!(target instanceof Element)) {
    hide()
    return
  }
  const host = target.closest("[data-tip]")
  if (!(host instanceof Element)) {
    if (active || delayTimer != null) hide()
    return
  }
  const text = host.getAttribute("data-tip")?.trim()
  if (!text) {
    hide()
    return
  }
  if (host !== active) show(host, text)
}

function onLeave(event: Event) {
  const next = event instanceof MouseEvent ? event.relatedTarget : null
  if (next instanceof Node && active?.contains(next)) return
  if (next instanceof Element && next.closest("[data-tip]") === active) return
  hide()
}

let bound = false

/** Enable document-level styled tips for `[data-tip]` hosts. Idempotent. */
export function bindDomTips() {
  if (bound || typeof document === "undefined") return
  bound = true
  document.addEventListener("pointerover", onMove)
  document.addEventListener("pointerout", onLeave)
  window.addEventListener("scroll", hide, true)
  window.addEventListener("blur", hide)
  window.addEventListener("resize", hide)
  window.addEventListener("keydown", hide)
  window.addEventListener("pointerdown", hide, true)
}

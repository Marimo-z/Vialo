/** Lightweight fixed tip for non-React hosts (CodeMirror widgets, etc.). */

import { tipIsInstant, tipMarkHidden, placeBubble, tipShowDelayMs } from "./tipTiming"

let bubble: HTMLSpanElement | null = null
// Track the host during the delay as well as while the bubble is visible.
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
  if (bubble && bubble.style.display !== "none") tipMarkHidden()
  active = null
  if (!bubble) return
  bubble.style.display = "none"
}

function paint(host: Element, text: string) {
  if (!host.isConnected || host.getAttribute("data-tip")?.trim() !== text) return hide()
  const selector = host.getAttribute("data-tip-overflow")
  if (selector !== null) {
    const label = selector ? host.querySelector(selector) : host
    if (!label || label.scrollWidth <= label.clientWidth) return hide()
  }
  const rect = host.getBoundingClientRect()
  const instant = tipIsInstant()
  const node = ensureBubble()
  const layer = host.closest("dialog[open]") ?? document.body
  if (node.parentElement !== layer) layer.appendChild(node)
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
}

function show(host: Element, text: string) {
  hide()
  active = host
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
  if ("pointerType" in event && event.pointerType === "touch") return
  if (event instanceof MouseEvent && event.buttons) return
  const target = event.target
  if (!(target instanceof Element)) {
    hide()
    return
  }
  const host = target.closest("[data-tip]")
  if (event.type === "focusin" && !target.matches(":focus-visible")) return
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
  if (!active) return
  const next = event instanceof MouseEvent || event instanceof FocusEvent ? event.relatedTarget : null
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
  document.addEventListener("focusin", onMove)
  document.addEventListener("focusout", onLeave)
  document.addEventListener("close", hide, true)
  window.addEventListener("dragstart", hide)
  window.addEventListener("pointercancel", hide)
  window.addEventListener("scroll", hide, true)
  window.addEventListener("blur", hide)
  window.addEventListener("resize", hide)
  window.addEventListener("keydown", hide)
  window.addEventListener("pointerdown", hide, true)
}

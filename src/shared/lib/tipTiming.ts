/** Delay the first tip, then allow a short handoff between adjacent controls. */
let lastHidden = -Infinity

export function tipIsInstant() {
  return Date.now() - lastHidden < 480
}

export function tipShowDelayMs() {
  return tipIsInstant() ? 0 : 400
}

export function tipMarkHidden() {
  lastHidden = Date.now()
}

export function placeBubble(rect: DOMRect, preferred: "top" | "bottom", width: number, height = 0) {
  const pad = 8
  const center = rect.left + rect.width / 2
  const above = rect.top - pad
  const below = window.innerHeight - rect.bottom - pad
  const flip = preferred === "top" ? above < height + pad && below > above : below < height + pad && above > below
  const bottom = flip ? preferred === "top" : preferred === "bottom"
  const top = bottom ? rect.bottom + pad : rect.top - pad
  const size = width || 160
  const left = Math.max(pad, Math.min(center - size / 2, window.innerWidth - pad - size))
  return { left, top, shiftX: center - (left + size / 2), bottom }
}

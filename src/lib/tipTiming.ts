/** Shared tip timing: first hover delays; subsequent tips in a burst open instantly. */

const TIP_DELAY_MS = 280
const TIP_INSTANT_WINDOW_MS = 480

let lastShownAt = 0
let openCount = 0

export function tipShowDelayMs(): number {
  return Date.now() - lastShownAt < TIP_INSTANT_WINDOW_MS ? 0 : TIP_DELAY_MS
}

export function tipMarkShown(instant: boolean) {
  lastShownAt = Date.now()
  openCount += 1
  return instant || openCount > 1
}

export function tipMarkHidden() {
  // Keep lastShownAt so a quick move to a neighbor stays instant.
}

export function tipIsInstant(): boolean {
  return Date.now() - lastShownAt < TIP_INSTANT_WINDOW_MS && lastShownAt > 0
}

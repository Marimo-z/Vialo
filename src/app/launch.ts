/** Minimum time the cover stays visible so a fast boot does not flash. */
const MIN_VISIBLE_MS = 560
/** Match #launch-screen opacity transition (+ a little slack). */
const FADE_MS = 340

type LaunchCleanup = () => void

function launchStartedAt(): number {
  const raw = document.documentElement.dataset.launchAt
  const parsed = raw ? Number(raw) : NaN
  return Number.isFinite(parsed) ? parsed : Date.now()
}

/** Fade the HTML cover after a short minimum dwell. Editor may already be ready
 * underneath — never block focus or input beyond removing the cover. */
export function dismissLaunchScreen(): LaunchCleanup | undefined {
  const screen = document.getElementById("launch-screen")
  if (!screen || screen.dataset.dismissing === "1") return
  screen.dataset.dismissing = "1"

  let waitTimer = 0
  let fadeTimer = 0
  let onEnd: ((event: TransitionEvent) => void) | null = null

  const finish = () => {
    if (onEnd) screen.removeEventListener("transitionend", onEnd)
    onEnd = null
    window.clearTimeout(fadeTimer)
    fadeTimer = 0
    screen.remove()
  }

  const leave = () => {
    screen.dataset.leaving = "1"
    screen.setAttribute("aria-hidden", "true")
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      finish()
      return
    }
    screen.classList.add("is-leaving")
    onEnd = (event: TransitionEvent) => {
      if (event.target === screen && event.propertyName === "opacity") finish()
    }
    screen.addEventListener("transitionend", onEnd)
    // Minimized windows may skip transitionend.
    fadeTimer = window.setTimeout(finish, FADE_MS)
  }

  const wait = Math.max(0, MIN_VISIBLE_MS - (Date.now() - launchStartedAt()))
  if (wait === 0) leave()
  else waitTimer = window.setTimeout(leave, wait)

  return () => {
    window.clearTimeout(waitTimer)
    waitTimer = 0
    if (onEnd) screen.removeEventListener("transitionend", onEnd)
    onEnd = null
    window.clearTimeout(fadeTimer)
    fadeTimer = 0
    // React Strict Mode remounts: allow the next effect to schedule dismiss again.
    if (screen.isConnected) {
      delete screen.dataset.dismissing
      delete screen.dataset.leaving
      screen.classList.remove("is-leaving")
    }
  }
}

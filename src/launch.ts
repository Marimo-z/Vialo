/** Fade the existing HTML cover over the already mounted editor. Never hold
 * readiness, focus, or pointer input hostage to an animation or a timer. */
export function dismissLaunchScreen() {
  const screen = document.getElementById("launch-screen")
  if (!screen) return
  screen.setAttribute("aria-hidden", "true")
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
    screen.remove()
    return
  }
  screen.classList.add("is-leaving")
  const remove = (event: TransitionEvent) => {
    if (event.target === screen && event.propertyName === "opacity") screen.remove()
  }
  screen.addEventListener("transitionend", remove)
  // A minimized window or an instant launch need not emit transitionend.
  const timer = window.setTimeout(() => screen.remove(), 220)
  return () => {
    screen.removeEventListener("transitionend", remove)
    window.clearTimeout(timer)
  }
}

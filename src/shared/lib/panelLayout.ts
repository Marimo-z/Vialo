export const panelSizes = {
  sidebar: { min: 180, max: 480, initial: 260 },
  ai: { min: 280, max: 520, initial: 360 },
} as const

/** Leave writing space when both rails are open. Clamp the displayed sizes,
 * not the saved preferences, so widening the window restores the user's layout. */
export function panelLayout(viewport: number, sidebar: number | null, ai: number | null) {
  const handles = (Number(sidebar !== null) + Number(ai !== null)) * 4
  const budget = viewport - Math.min(320, Math.round(viewport * .38)) - handles
  const l = panelSizes.sidebar, r = panelSizes.ai
  const leftMax = Math.max(l.min, Math.min(l.max, budget - (ai !== null ? r.min : 0)))
  const left = sidebar === null ? 0 : Math.max(l.min, Math.min(sidebar, leftMax))
  const rightMax = Math.max(r.min, Math.min(r.max, budget - left))
  const right = ai === null ? 0 : Math.max(r.min, Math.min(ai, rightMax))
  return { left, leftMax, right, rightMax }
}

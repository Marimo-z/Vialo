const header = document.querySelector("[data-header]")
const menuToggle = document.querySelector("[data-menu-toggle]")
const siteNav = document.querySelector("#site-nav")

function syncHeader() {
  header?.classList.toggle("is-scrolled", window.scrollY > 24)
}

function closeMenu() {
  siteNav?.classList.remove("is-open")
  menuToggle?.setAttribute("aria-expanded", "false")
  menuToggle?.setAttribute("aria-label", "展开导航")
}

menuToggle?.addEventListener("click", () => {
  const open = menuToggle.getAttribute("aria-expanded") !== "true"
  siteNav?.classList.toggle("is-open", open)
  menuToggle.setAttribute("aria-expanded", String(open))
  menuToggle.setAttribute("aria-label", open ? "收起导航" : "展开导航")
})

siteNav?.querySelectorAll("a").forEach(link => {
  link.addEventListener("click", closeMenu)
})

document.addEventListener("click", event => {
  if (!siteNav?.classList.contains("is-open")) return
  if (siteNav.contains(event.target) || menuToggle?.contains(event.target)) return
  closeMenu()
})

document.addEventListener("keydown", event => {
  if (event.key === "Escape") closeMenu()
})

window.addEventListener("scroll", syncHeader, { passive: true })
syncHeader()

const revealItems = document.querySelectorAll("[data-reveal]")
if ("IntersectionObserver" in window) {
  const revealObserver = new IntersectionObserver(
    entries => {
      entries.forEach(entry => {
        if (!entry.isIntersecting) return
        entry.target.classList.add("is-visible")
        revealObserver.unobserve(entry.target)
      })
    },
    { rootMargin: "0px 0px -8% 0px", threshold: 0.08 },
  )
  revealItems.forEach(item => revealObserver.observe(item))
} else {
  revealItems.forEach(item => item.classList.add("is-visible"))
}

const demoTabs = [...document.querySelectorAll("[data-demo-tab]")]
const demoPanes = [...document.querySelectorAll("[data-demo-pane]")]

function activateDemo(name, focus = false) {
  demoTabs.forEach(tab => {
    const active = tab.dataset.demoTab === name
    tab.classList.toggle("is-active", active)
    tab.setAttribute("aria-selected", String(active))
    tab.tabIndex = active ? 0 : -1
    if (active && focus) tab.focus()
  })
  demoPanes.forEach(pane => {
    const active = pane.dataset.demoPane === name
    pane.hidden = !active
    pane.classList.toggle("is-active", active)
  })
}

demoTabs.forEach((tab, index) => {
  tab.addEventListener("click", () => activateDemo(tab.dataset.demoTab))
  tab.addEventListener("keydown", event => {
    if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return
    event.preventDefault()
    const offset = event.key === "ArrowRight" ? 1 : -1
    const next = demoTabs[(index + offset + demoTabs.length) % demoTabs.length]
    activateDemo(next.dataset.demoTab, true)
  })
})

document.querySelectorAll("[data-year]").forEach(node => {
  node.textContent = String(new Date().getFullYear())
})

const ribbon = document.querySelector("[data-ribbon]")
const ribbonGroup = ribbon?.querySelector("[data-ribbon-group]")

function setupRibbon() {
  if (!ribbon || !ribbonGroup) return

  const groupWidth = ribbonGroup.getBoundingClientRect().width
  if (!groupWidth) return

  const viewportWidth = document.documentElement.clientWidth
  const groupCount = Math.max(3, Math.ceil(viewportWidth / groupWidth) + 2)

  const groups = Array.from(ribbon.querySelectorAll(".ribbon-group"))
  if (groups.length !== groupCount) {
    groups.slice(1).forEach(group => group.remove())
    for (let index = 1; index < groupCount; index += 1) {
      const clone = ribbonGroup.cloneNode(true)
      clone.removeAttribute("data-ribbon-group")
      clone.setAttribute("aria-hidden", "true")
      ribbon.append(clone)
    }
  }

  ribbon.style.setProperty("--marquee-shift", `-${100 / groupCount}%`)
  ribbon.style.setProperty(
    "--marquee-duration",
    `${Math.max(18, Math.min(36, groupWidth / 50))}s`,
  )
}

setupRibbon()
document.fonts?.ready.then(setupRibbon)

let ribbonResizeTimer
window.addEventListener("resize", () => {
  window.clearTimeout(ribbonResizeTimer)
  ribbonResizeTimer = window.setTimeout(setupRibbon, 180)
})

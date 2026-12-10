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

document.querySelectorAll("[data-lang]").forEach(link => {
  link.addEventListener("click", () => {
    try {
      window.localStorage.setItem("vialo-lang", link.dataset.lang)
    } catch (error) {
      /* storage can be blocked; the language link still works */
    }
  })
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

const reduceMotionQuery = window.matchMedia("(prefers-reduced-motion: reduce)")

function collectSegments(element) {
  const segments = []

  element.childNodes.forEach(node => {
    if (node.nodeType === Node.TEXT_NODE) {
      segments.push({ text: node.textContent })
    } else if (node.nodeType === Node.ELEMENT_NODE) {
      segments.push({ text: node.textContent, className: node.className })
    }
  })

  return segments.map((segment, index) => {
    let text = segment.text.replace(/\s+/g, " ")
    if (index === 0) text = text.replace(/^\s+/, "")
    if (index === segments.length - 1) text = text.replace(/\s+$/, "")
    return { text, className: segment.className }
  })
}

function typeSegments(element, segments, speed, done, caretClass) {
  element.textContent = ""

  let caret = null
  if (caretClass) {
    caret = document.createElement("span")
    caret.className = caretClass
    caret.setAttribute("aria-hidden", "true")
    element.appendChild(caret)
  }

  let segmentIndex = 0
  let charIndex = 0
  let span = null

  function step() {
    if (segmentIndex >= segments.length) {
      caret?.remove()
      done?.()
      return
    }

    const segment = segments[segmentIndex]
    if (!span) {
      span = document.createElement("span")
      if (segment.className) span.className = segment.className
      element.insertBefore(span, caret)
    }

    span.textContent += segment.text[charIndex] ?? ""
    charIndex += 1

    if (charIndex >= segment.text.length) {
      segmentIndex += 1
      charIndex = 0
      span = null
    }

    window.setTimeout(step, speed + Math.random() * 26)
  }

  step()
}

const typeLine = document.querySelector("[data-type-line]")
if (typeLine && !reduceMotionQuery.matches) {
  const phrase = typeLine.textContent
    .replace(/\s+/g, " ")
    .trim()
    .replace(/([，。！？；：、])\s+/g, "$1")

  typeLine.style.minHeight = `${typeLine.offsetHeight}px`

  const caret = document.createElement("span")
  caret.className = "type-caret"
  caret.setAttribute("aria-hidden", "true")

  typeLine.textContent = ""
  typeLine.appendChild(caret)

  const baseSpeed = Math.max(24, Math.min(44, Math.round(2600 / phrase.length)))
  let typed = 0
  function typeNext() {
    if (typed >= phrase.length) {
      window.setTimeout(() => caret.classList.add("is-done"), 1800)
      return
    }

    const char = phrase[typed]
    typeLine.insertBefore(document.createTextNode(char), caret)
    typed += 1
    const pause = /[。！？.!?]/.test(char) ? 260 : /[，、：；,;:]/.test(char) ? 120 : 0
    window.setTimeout(typeNext, baseSpeed + pause + Math.random() * 18)
  }

  window.setTimeout(typeNext, 520)
}

const codeLine = document.querySelector("[data-type-code]")
if (codeLine && !reduceMotionQuery.matches) {
  const segments = collectSegments(codeLine)
  codeLine.style.minHeight = `${codeLine.offsetHeight}px`
  codeLine.style.minWidth = `${Math.ceil(codeLine.getBoundingClientRect().width)}px`
  window.setTimeout(() => typeSegments(codeLine, segments, 42), 1500)
}

const liveDemo = document.querySelector("[data-live-demo]")
if (liveDemo && !reduceMotionQuery.matches) {
  const sources = Array.from(liveDemo.querySelectorAll("[data-live-src]"))
  const outputs = Array.from(liveDemo.querySelectorAll("[data-live-out]"))
  const sourceSegments = sources.map(collectSegments)

  liveDemo.classList.add("is-animated")
  sources.forEach(source => {
    source.style.minHeight = `${source.offsetHeight}px`
    source.textContent = ""
  })

  let liveRun = 0

  function playLiveDemo() {
    const run = (liveRun += 1)
    let index = 0

    liveDemo.classList.remove("is-resetting")
    outputs.forEach(output => output.classList.remove("is-on"))

    function nextLine() {
      if (run !== liveRun) return

      if (index >= sources.length) {
        window.setTimeout(() => {
          if (run !== liveRun) return
          liveDemo.classList.add("is-resetting")
          outputs.forEach(output => output.classList.remove("is-on"))
          window.setTimeout(() => {
            if (run !== liveRun) return
            sources.forEach(source => {
              source.textContent = ""
            })
            playLiveDemo()
          }, 760)
        }, 2800)
        return
      }

      const current = index
      typeSegments(sources[current], sourceSegments[current], 52, () => {
        if (run !== liveRun) return
        outputs[current]?.classList.add("is-on")
        index += 1
        window.setTimeout(nextLine, 430)
      }, "type-caret type-caret-inline")
    }

    nextLine()
  }

  if ("IntersectionObserver" in window) {
    const liveObserver = new IntersectionObserver(
      entries => {
        if (!entries.some(entry => entry.isIntersecting)) return
        liveObserver.disconnect()
        playLiveDemo()
      },
      { threshold: 0.35 },
    )
    liveObserver.observe(liveDemo)
  } else {
    playLiveDemo()
  }
}

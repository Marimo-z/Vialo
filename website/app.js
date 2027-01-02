const header = document.querySelector("[data-header]")
const menuToggle = document.querySelector("[data-menu-toggle]")
const siteNav = document.querySelector("#site-nav")

const openLabel = menuToggle?.getAttribute("aria-label")
const closeLabel = document.documentElement.lang === "en" ? "Close navigation" : "收起导航"

// Accumulate small trackpad movements and clamp overscroll at both edges.
let lastY = window.scrollY
let travel = 0
let headerFrame = 0
const motion = matchMedia("(prefers-reduced-motion: reduce)")
const navSections = [...siteNav.querySelectorAll('a[href^="#"]')]
  .map(link => ({ link, section: document.querySelector(link.hash) }))
  .filter(item => item.section)

function syncHeader() {
  headerFrame = 0
  const limit = Math.max(0, document.documentElement.scrollHeight - innerHeight)
  const y = Math.max(0, Math.min(window.scrollY, limit))
  const delta = y - lastY
  lastY = y
  if (delta * travel < 0) travel = 0
  travel += delta
  const pinned = y < 100 || motion.matches || siteNav.classList.contains("is-open") ||
    header.querySelector(":focus-visible")
  if (pinned || travel < -10) header.classList.remove("is-hidden")
  else if (travel > 32) header.classList.add("is-hidden")
  if (pinned) travel = 0
  if (y > 36 || y < 12) header.classList.toggle("is-scrolled", y > 36)

  const line = Math.min(innerHeight * .34, 260)
  for (const { link, section } of navSections) {
    const rect = section.getBoundingClientRect()
    const current = rect.top <= line && rect.bottom > line
    if (current && !link.hasAttribute("aria-current")) link.setAttribute("aria-current", "location")
    else if (!current) link.removeAttribute("aria-current")
  }
}

function scheduleHeader() {
  if (!headerFrame) headerFrame = requestAnimationFrame(syncHeader)
}

function closeMenu() {
  siteNav?.classList.remove("is-open")
  menuToggle?.setAttribute("aria-expanded", "false")
  menuToggle?.setAttribute("aria-label", openLabel)
}

menuToggle?.addEventListener("click", () => {
  const open = menuToggle.getAttribute("aria-expanded") !== "true"
  siteNav?.classList.toggle("is-open", open)
  menuToggle.setAttribute("aria-expanded", String(open))
  menuToggle.setAttribute("aria-label", open ? closeLabel : openLabel)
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
  if (event.key === "Escape" && siteNav.classList.contains("is-open")) {
    closeMenu()
    menuToggle.focus({ preventScroll: true })
  }
})

window.addEventListener("scroll", scheduleHeader, { passive: true })
window.addEventListener("resize", scheduleHeader)
header.addEventListener("focusin", () => header.classList.remove("is-hidden"))
watchMedia(motion, scheduleHeader)
watchMedia(matchMedia("(max-width: 760px)"), closeMenu)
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

const demoStage = document.querySelector(".demo-stage")
const demoPlay = document.querySelector(".demo-play")
let demoPaused = false
let demoVisible = true
let demoTimer

function scheduleDemo() {
  clearTimeout(demoTimer)
  const paused = demoPaused || motion.matches
  demoPlay.hidden = motion.matches
  demoPlay.classList.toggle("paused", paused)
  const labels = document.documentElement.lang === "en"
    ? ["Pause slideshow", "Resume slideshow"] : ["暂停自动切换", "继续自动切换"]
  demoPlay.setAttribute("aria-label", labels[Number(paused)])
  if (paused || !demoVisible || document.hidden || document.querySelector(".demo-tab:focus-visible")) return
  demoTimer = setTimeout(() => {
    const index = demoTabs.findIndex(tab => tab.classList.contains("is-active"))
    activateDemo(demoTabs[(index + 1) % demoTabs.length].dataset.demoTab)
  }, 6000)
}

demoPlay.addEventListener("click", () => {
  demoPaused = !demoPaused
  scheduleDemo()
})
document.addEventListener("visibilitychange", scheduleDemo)
watchMedia(motion, scheduleDemo)
if ("IntersectionObserver" in window) {
  new IntersectionObserver(([entry]) => {
    demoVisible = entry.intersectionRatio >= .25
    scheduleDemo()
  }, { threshold: .25 }).observe(demoStage)
}
scheduleDemo()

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
    if (active && pane.hidden && !motion.matches) {
      pane.animate([
        { opacity: 0, transform: "translateY(12px) scale(.99)" },
        { opacity: 1, transform: "none" }
      ], {duration: 460, easing: "cubic-bezier(.22,.75,.2,1)"})
    }
    pane.hidden = !active
    pane.classList.toggle("is-active", active)
  })
  scheduleDemo()
}

demoTabs.forEach((tab, index) => {
  tab.addEventListener("focus", scheduleDemo)
  tab.addEventListener("blur", () => queueMicrotask(scheduleDemo))
  tab.addEventListener("click", () => activateDemo(tab.dataset.demoTab))
  tab.addEventListener("keydown", event => {
    if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return
    event.preventDefault()
    const offset = event.key === "ArrowRight" ? 1 : -1
    const next = event.key === "Home" ? demoTabs[0] : event.key === "End" ? demoTabs[demoTabs.length - 1]
      : demoTabs[(index + offset + demoTabs.length) % demoTabs.length]
    activateDemo(next.dataset.demoTab, true)
  })
})

const sample = document.querySelector(".palette-page")
const swatches = document.querySelectorAll(".palette-options button")
for (const button of swatches) {
  button.addEventListener("click", () => {
    for (const option of swatches) option.setAttribute("aria-pressed", String(option === button))
    sample.dataset.sample = button.dataset.palette
    sample.querySelector("small").textContent = button.getAttribute("aria-label")
  })
}

// Move only the illustrations, keeping the surrounding text and grid still.
for (const art of document.querySelectorAll(".workspace-art, .math-art, .export-art, .languages")) {
  const card = art.closest(".feature-card")
  card.addEventListener("pointermove", event => {
    if (motion.matches || event.pointerType !== "mouse") return
    const bounds = card.getBoundingClientRect()
    const x = (event.clientX - bounds.left) / bounds.width - .5
    const y = (event.clientY - bounds.top) / bounds.height - .5
    art.style.translate = `${x * 12}px ${y * 10}px`
    art.style.rotate = `${x * 5}deg`
  })
  card.addEventListener("pointerleave", () => {
    art.style.translate = ""
    art.style.rotate = ""
  })
}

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

const root = document.documentElement
const themeButton = document.querySelector(".theme-toggle")
const preview = document.querySelector(".product img")
const stage = document.querySelector(".gallery-stage")
const gallery = document.querySelector(".product")
const english = root.lang === "en"
const slides = [
  ["panes", "多文档分屏", "Side-by-side editing"],
  ["split-view", "分栏预览", "Split view"],
  ["ai-assistant", "AI 辅助", "AI assistant"],
  ["ai-translation", "AI 翻译", "AI translation"],
  ["preferences", "偏好设置", "Preferences"]
]
let slide = 0
let renderId = 0

async function showSlide(index) {
  scheduleSlide()
  const id = ++renderId
  const direction = Math.sign(index - slide)
  slide = (index + slides.length) % slides.length
  const [file, zh, en] = slides[slide]
  const label = english ? en : zh
  const image = new Image()
  image.src = `../assets/gallery/${file}-${root.dataset.theme}.png`
  try {
    await image.decode()
  } catch {
    if (!image.naturalWidth) return
  }
  if (id !== renderId) return
  stage.querySelector(".outgoing")?.remove()
  preview.getAnimations().forEach(animation => animation.cancel())
  if (direction && !motion.matches && preview.naturalWidth) {
    const previous = preview.cloneNode()
    previous.className = "outgoing"
    previous.alt = ""
    preview.after(previous)
    const timing = { duration: 520, easing: "cubic-bezier(.22,.75,.2,1)" }
    previous.animate([
      { transform: "translateX(0)", opacity: 1 },
      { transform: `translateX(${-direction * 9}%)`, opacity: 0 }
    ], timing).onfinish = () => previous.remove()
    preview.animate([
      { transform: `translateX(${direction * 12}%)`, opacity: 0 },
      { transform: "translateX(0)", opacity: 1 }
    ], timing)
  }
  preview.src = image.src
  preview.alt = "Vialo · " + label
  gallery.querySelector("strong").textContent = label
  gallery.querySelector(".slide-count").textContent = "0" + (slide + 1) + " / 0" + slides.length

}

gallery.querySelectorAll("[data-step]").forEach(button => {
  button.addEventListener("click", () => showSlide(slide + Number(button.dataset.step)))
})
gallery.addEventListener("keydown", event => {
  if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return
  event.preventDefault()
  showSlide(slide + (event.key === "ArrowRight" ? 1 : -1))
})
let autoplay
let hovering = false
let galleryVisible = true
function scheduleSlide() {
  clearTimeout(autoplay)
  if (!galleryVisible || hovering || document.hidden || motion.matches || stage.querySelector(":focus-visible")) return
  autoplay = setTimeout(() => showSlide(slide + 1), 5000)
}
stage.addEventListener("pointerenter", event => {
  hovering = event.pointerType === "mouse"
  scheduleSlide()
})
stage.addEventListener("pointerleave", () => {
  hovering = false
  scheduleSlide()
})
stage.addEventListener("focusin", scheduleSlide)
stage.addEventListener("focusout", scheduleSlide)
document.addEventListener("visibilitychange", scheduleSlide)
watchMedia(motion, scheduleSlide)
if ("IntersectionObserver" in window) {
  new IntersectionObserver(([entry]) => {
    galleryVisible = entry.isIntersecting
    scheduleSlide()
  }).observe(stage)
}

let touch
stage.addEventListener("touchstart", event => {
  touch = event.touches.length === 1 ? event.touches[0] : null
}, { passive: true })
stage.addEventListener("touchend", event => {
  if (!touch || event.touches.length) return
  const dx = event.changedTouches[0].clientX - touch.clientX
  const dy = event.changedTouches[0].clientY - touch.clientY
  if (Math.abs(dx) > Math.max(42, Math.abs(dy) * 1.5)) {
    event.preventDefault()
    showSlide(slide + (dx < 0 ? 1 : -1))
  }
})

const systemTheme = matchMedia("(prefers-color-scheme: dark)")
let preference
try {
  preference = localStorage.getItem("vialo-theme")
} catch { /* Use the system appearance when storage is disabled. */ }

function applyTheme() {
  const dark = preference ? preference === "dark" : systemTheme.matches
  const theme = dark ? "dark" : "light"
  root.dataset.theme = theme
  const labels = root.lang === "en" ? ["Switch to dark mode", "Switch to light mode"] : ["切换至深色模式", "切换至浅色模式"]
  themeButton.setAttribute("aria-label", labels[Number(dark)])
  themeButton.hidden = false
  root.style.colorScheme = theme
  const ready = showSlide(slide)
  document.querySelector('meta[name="theme-color"]').content = getComputedStyle(root).getPropertyValue("--paper").trim()
  return ready
}

const firstSlide = applyTheme()

function watchMedia(query, listener) {
  if (query.addEventListener) query.addEventListener("change", listener)
  else query.addListener(listener)
}
watchMedia(systemTheme, applyTheme)

function toggleTheme() {
  preference = root.dataset.theme === "light" ? "dark" : "light"
  applyTheme()
  try {
    localStorage.setItem("vialo-theme", preference)
  } catch { /* The selected theme still applies to this page. */ }
}

let activeTransition
themeButton.addEventListener("click", async event => {
  if (activeTransition) return
  if (motion.matches || !document.startViewTransition || !root.animate ||
      !window.CSS || !CSS.supports("clip-path", "circle(1px at 0 0)") ||
      !window.KeyframeEffect || !("pseudoElement" in KeyframeEffect.prototype)) {
    toggleTheme()
    return
  }

  const rect = themeButton.getBoundingClientRect()
  const x = event.detail ? event.clientX : rect.left + rect.width / 2
  const y = event.detail ? event.clientY : rect.top + rect.height / 2
  const radius = Math.ceil(Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y)))
  let updated = false
  function updateOnce() {
    if (updated) return
    updated = true
    toggleTheme()
  }

  try {
    activeTransition = document.startViewTransition(updateOnce)
    await activeTransition.ready
    if (!motion.matches) {
      root.animate({
        clipPath: [0, radius].map(r => `circle(${r}px at ${x}px ${y}px)`)
      }, {
        duration: 540,
        easing: "cubic-bezier(.22,.65,.3,1)",
        pseudoElement: "::view-transition-new(root)"
      })
    }
    await activeTransition.finished
  } catch {
    activeTransition?.skipTransition()
    updateOnce()
  } finally {
    activeTransition = null
  }
})
watchMedia(motion, () => {
  if (motion.matches) activeTransition?.skipTransition()
})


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

const liveDemo = document.querySelector("[data-live-demo]")
if (liveDemo && !motion.matches) {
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

const intro = document.querySelector(".hero-lead [aria-hidden]")
const taglines = root.lang === "en"
  ? ["Let thoughts take shape.", "Back to the words.", "Less noise. More ideas.",
     "A place for every idea.", "Write simply. Think freely."]
  : ["让思绪，自由成文。", "回归文字本身。", "少一些打扰，多一些表达。",
     "让灵感有处安放。", "简单记录，自由表达。"]

let taglineTimer
function syncTaglines() {
  clearTimeout(taglineTimer)
  intro.classList.toggle("typing", !motion.matches)
  if (motion.matches) {
    intro.textContent = taglines[0]
    return
  }
  if (document.hidden) return

  let index = 0
  let length = 0
  let deleting = false
  function tick() {
    const line = taglines[index]
    length += deleting ? -1 : 1
    intro.textContent = line.slice(0, length)
    let delay = (deleting ? 460 : 1450) / line.length
    if (length === line.length) {
      deleting = true
      delay = 2300
    } else if (!length) {
      deleting = false
      index = (index + 1) % taglines.length
      delay = 260
    }
    taglineTimer = setTimeout(tick, delay)
  }
  tick()
}
watchMedia(motion, syncTaglines)
document.addEventListener("visibilitychange", syncTaglines)

// Sample the paths from vialo-mark.svg in a 100-unit coordinate system.
function animateMark(canvas) {
  const ctx = canvas.getContext("2d")
  const outline = new Path2D("M53 24 66 8M86 24 73 40M62 5l28 22M53 24A35 35 0 1 0 73 40")
  const ink = new Path2D("M18 51Q30 50 42 62Q54 50 66 51A24.5 24.5 0 1 1 18 51Z")
  ink.moveTo(48, 41)
  ink.arc(43, 41, 5, 0, Math.PI * 2)
  ctx.lineWidth = 8
  ctx.lineCap = ctx.lineJoin = "round"
  const dots = []
  for (let y = 0; y < 100; y += 1.08) {
    for (let x = 0; x < 100; x += 1.08) {
      const edge = ctx.isPointInStroke(outline, x, y)
      if (!edge && !ctx.isPointInPath(ink, x, y)) continue
      const scatter = Math.random() < .09 ? 12 : .55
      dots.push({
        x: x + (Math.random() - .5) * scatter,
        y: y + (Math.random() - .5) * scatter,
        dx: 0, dy: 0, phase: Math.random() * 6.28,
        radius: .21 + Math.random() * .39,
        color: edge ? (x > y ? "#ea722a" : "#cd501d") : (y > 66 ? "#ee8823" : "#f5aa34")
      })
    }
  }

  canvas.width = 1120
  canvas.height = 1000
  ctx.setTransform(7.4, 0, 0, 7.4, 190, 154)
  let pointer = null
  let frame
  let visible = true
  let last = -100
  function draw(now) {
    if (now - last < 25 && !motion.matches) {
      frame = requestAnimationFrame(draw)
      return
    }
    last = now
    ctx.clearRect(-30, -30, 170, 170)
    const still = motion.matches
    const t = now / 1000
    for (const dot of dots) {
      let tx = 0, ty = 0
      if (pointer && !still) {
        const x = dot.x - pointer.x
        const y = dot.y - pointer.y
        const distance = Math.hypot(x, y)
        const force = Math.max(0, 18 - distance) / Math.max(.2, distance)
        tx = x * force
        ty = y * force
      }
      dot.dx = still ? 0 : dot.dx + (tx - dot.dx) * (pointer ? .24 : .095)
      dot.dy = still ? 0 : dot.dy + (ty - dot.dy) * (pointer ? .24 : .095)
      const drift = still ? 0 : Math.sin(t * 1.6 + dot.phase)
      const lift = still ? 0 : Math.sin(t + dot.x / 35)
      ctx.beginPath()
      ctx.fillStyle = dot.color
      ctx.arc(dot.x + dot.dx + drift * .33, dot.y + dot.dy + lift + drift * .24, dot.radius, 0, Math.PI * 2)
      ctx.fill()
    }
    if (!still && visible) frame = requestAnimationFrame(draw)
  }
  function sync() {
    cancelAnimationFrame(frame)
    last = -100
    if (visible) draw(performance.now())
  }
  function track(event) {
    pointer = {
      x: (event.offsetX / canvas.clientWidth * 1120 - 190) / 7.4,
      y: (event.offsetY / canvas.clientHeight * 1000 - 154) / 7.4
    }
  }
  canvas.addEventListener("pointermove", track)
  canvas.addEventListener("pointerdown", track)
  for (const event of ["pointerleave", "pointercancel", "pointerup"]) {
    canvas.addEventListener(event, () => { pointer = null })
  }
  watchMedia(motion, sync)
  if ("IntersectionObserver" in window) {
    new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting
      sync()
    }).observe(canvas)
  }
  sync()
}

animateMark(document.querySelector("#particles"))

function setupGrid() {
  const grid = document.querySelector(".hero-grid")
  let x, y, targetX, targetY, frame, fade
  function follow() {
    frame = 0
    x += (targetX - x) * .14
    y += (targetY - y) * .14
    grid.style.setProperty("--x", x + "px")
    grid.style.setProperty("--y", y + "px")
    if (Math.hypot(targetX - x, targetY - y) > .5) frame = requestAnimationFrame(follow)
  }
  function dim() { grid.classList.remove("lit") }
  grid.parentElement.addEventListener("pointerleave", dim)
  grid.parentElement.addEventListener("pointermove", event => {
    if (motion.matches || event.pointerType !== "mouse" || innerWidth <= 760) return
    const rect = grid.getBoundingClientRect()
    if (event.clientY > rect.bottom) return dim()
    targetX = event.clientX - rect.left
    targetY = event.clientY - rect.top
    if (!grid.classList.contains("lit")) {
      x = targetX
      y = targetY
    }
    grid.classList.add("lit")
    if (!frame) frame = requestAnimationFrame(follow)
    clearTimeout(fade)
    fade = setTimeout(dim, 950)
  })
}
setupGrid()

async function enterSite() {
  const delay = motion.matches ? 0 : 850
  await Promise.allSettled([
    firstSlide,
    document.fonts.ready,
    new Promise(resolve => setTimeout(resolve, Math.max(0, window.loadingStart + delay - performance.now())))
  ])
  await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))
  clearTimeout(window.loadFallback)
  root.classList.remove("loading")
  syncTaglines()
}
enterSite()

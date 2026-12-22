// A round body and a smaller neck joined at a fixed distance model each logo.
;(() => {
  const canvas = document.querySelector("canvas.ink-shelf")
  const ctx = canvas.getContext("2d")
  const reduced = matchMedia("(prefers-reduced-motion: reduce)")
  const outline = new Path2D("M53 24 66 8M86 24 73 40M62 5l28 22M53 24A35 35 0 1 0 73 40")
  const ink = new Path2D("M18 51Q30 50 42 62Q54 50 66 51A24.5 24.5 0 1 1 18 51Z")
  ink.moveTo(48, 41)
  ink.arc(43, 41, 5, 0, Math.PI * 2)
  const colors = ["#ec813b", "#c08450", "#f3b45b", "#a49380", "#de6329"]
  const clamp = (v, min, max) => Math.max(min, Math.min(max, v))
  let width, height, bottles, visible = false, frame, previous, elapsed, ticks
  let held, pointer, down, bubble, lastScroll = scrollY

  function point(x, y, r) {
    return { x, y, r, px: x, py: y }
  }

  function reset() {
    width = canvas.clientWidth
    height = canvas.clientHeight
    const ratio = Math.min(devicePixelRatio, 2)
    canvas.width = width * ratio
    canvas.height = height * ratio
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0)
    ctx.lineCap = ctx.lineJoin = "round"
    held = bubble = null
    canvas.classList.remove("is-dragging")
    const count = width < 760 ? clamp(Math.round(width / 31), 9, 20) : clamp(Math.round(width / 37), 21, 50)
    bottles = Array.from({length: count}, (_, i) => {
      const r = (width < 760 ? 11 : 15.5) + Math.random() * (width < 760 ? 5.5 : 9)
      const x = (i + .5) * width / count
      const y = reduced.matches ? height - r : -r - Math.random() * 90
      const a = Math.random() * 6.28
      const len = r * 1.22
      return {
        parts: [point(x, y, r), point(x + len * Math.cos(a), y + len * Math.sin(a), r * .53)],
        len, color: colors[i % colors.length], filled: i % 3 !== 1,
        delay: reduced.matches ? 0 : Math.floor(Math.random() * 58)
      }
    })
    canvas.style.cursor = ""
    if (reduced.matches) {
      for (let i = 0; i < 100; i++) step()
      paint()
    } else wake()
  }

  // Verlet integration with several constraint passes to keep piles stable.
  function separate(a, b, length, joint = false) {
    const dx = b.x - a.x, dy = b.y - a.y
    const squared = dx * dx + dy * dy
    if (!joint && squared >= length * length) return
    const distance = Math.sqrt(squared) || .001
    const scale = (distance - length) / distance
    const weight = b.r * b.r / (a.r * a.r + b.r * b.r)
    a.x += dx * scale * weight
    a.y += dy * scale * weight
    b.x -= dx * scale * (1 - weight)
    b.y -= dy * scale * (1 - weight)
  }

  function step() {
    for (const bottle of bottles) {
      if (bottle.delay > 0) { bottle.delay--; continue }
      for (const p of bottle.parts) {
        const vx = clamp((p.x - p.px) * .984, -13, 13)
        const vy = clamp((p.y - p.py) * .984, -13, 13)
        p.px = p.x
        p.py = p.y
        p.x += vx
        p.y += vy + .36
      }
    }
    for (let pass = 0; pass < 4; pass++) {
      for (let i = 0; i < bottles.length; i++) {
        const { parts, len, delay } = bottles[i]
        if (delay) continue
        separate(parts[0], parts[1], len, true)
        for (let j = 0; j < i; j++) {
          const other = bottles[j]
          if (other.delay || Math.abs(parts[0].x - other.parts[0].x) > 100) continue
          for (const p of parts) for (const q of other.parts) separate(p, q, p.r + q.r)
        }
        for (const p of parts) {
          if (p === held) {
            p.x += (pointer.x - p.x) * .45
            p.y += (clamp(pointer.y, p.r + 2, height - p.r - 2) - p.y) * .45
          }
          p.x = clamp(p.x, p.r + 2, width - p.r - 2)
          if (p.y > height - p.r - 2) {
            const impact = p.y - p.py
            p.y = height - p.r - 2
            p.py = p.y + Math.max(0, impact - 1) * .32
            p.px += (p.x - p.px) * .2
          }
        }
      }
    }
    if (bubble && ++bubble.age > 42) bubble = null
  }

  function paint() {
    ctx.clearRect(0, 0, width, height)
    for (const {parts: [a,b], color, filled, delay} of bottles) {
      if (delay) continue
      ctx.save()
      ctx.translate(a.x, a.y)
      ctx.rotate(Math.atan2(b.y - a.y, b.x - a.x) + .89)
      ctx.scale(a.r / 39, a.r / 39)
      ctx.translate(-42, -51)
      ctx.lineWidth = 6
      ctx.strokeStyle = color
      ctx.stroke(outline)
      ctx.fillStyle = filled ? "#ffb344" : color
      ctx.globalAlpha = filled ? .9 : .23
      ctx.fill(ink)
      ctx.restore()
    }
    if (bubble) {
      const {x,y,age} = bubble
      ctx.save()
      ctx.globalAlpha = 1 - age / 42
      ctx.strokeStyle = "#ffb344"
      for (let i = 0; i < 3; i++) {
        ctx.beginPath()
        ctx.arc(x + Math.sin(age * .1 + i * 2) * 12, y - age * (1 + i * .6), 3 + i, 0, Math.PI * 2)
        ctx.stroke()
      }
      ctx.restore()
    }
  }

  function loop(now) {
    frame = 0
    if (!visible || document.hidden || reduced.matches) return
    elapsed += Math.min(50, now - previous)
    previous = now
    while (elapsed >= 1000 / 60) {
      step()
      ticks--
      elapsed -= 1000 / 60
    }
    paint()
    if (ticks > 0 || held) frame = requestAnimationFrame(loop)
  }
  function wake() {
    if (!visible || reduced.matches || document.hidden) return
    ticks = 260
    if (!frame) {
      previous = performance.now()
      elapsed = 0
      frame = requestAnimationFrame(loop)
    }
  }

  function track(event) {
    pointer = { x: event.offsetX, y: event.offsetY }
    for (const {parts} of bottles) {
      for (const p of parts) {
        if (Math.hypot(pointer.x - p.x, pointer.y - p.y) <= p.r) return p
      }
    }
  }
  canvas.addEventListener("pointerdown", event => {
    if (reduced.matches || !event.isPrimary || event.button !== 0) return
    held = track(event)
    if (!held) return
    canvas.classList.add("is-dragging")
    down = pointer
    canvas.setPointerCapture(event.pointerId)
    canvas.style.cursor = "grabbing"
    wake()
  })
  canvas.addEventListener("pointermove", event => {
    if (reduced.matches || !event.isPrimary) return
    const hit = track(event)
    if (held) return
    canvas.style.cursor = hit ? "grab" : ""
    if (event.pointerType !== "mouse") return
    for (const {parts: [p]} of bottles) {
      const d = Math.hypot(p.x - pointer.x, p.y - pointer.y)
      if (d > p.r + 18) continue
      p.px -= clamp(event.movementX * .09, -1.7, 1.7)
      p.py += .45
      wake()
    }
  })
  function release(event) {
    if (!held || !event.isPrimary) return
    if (event.type === "pointerup" && Math.hypot(pointer.x - down.x, pointer.y - down.y) < 7) {
      bubble = { ...pointer, age: 0 }
    }
    held = null
    canvas.classList.remove("is-dragging")
    canvas.style.cursor = ""
    wake()
  }
  canvas.addEventListener("pointerup", release)
  canvas.addEventListener("lostpointercapture", release)
  window.addEventListener("scroll", () => {
    const impulse = clamp((scrollY - lastScroll) * .018, -1.6, 1.6)
    lastScroll = scrollY
    if (!visible || reduced.matches || !impulse) return
    for (const {parts: [p]} of bottles) {
      p.px -= impulse * .45
      p.py += Math.abs(impulse) * .8
    }
    wake()
  }, {passive: true})
  document.addEventListener("visibilitychange", wake)
  reduced.addEventListener("change", reset)
  reset()
  new ResizeObserver(() => {
    if (width !== canvas.clientWidth || height !== canvas.clientHeight) reset()
  }).observe(canvas)
  new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting
    if (visible) wake()
  }).observe(canvas)
})()

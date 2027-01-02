import { t } from "../../shared/i18n"
import { clamp, label, toolIcon } from "./bodyOverlay"
import "./imageLightbox.css"

export function openImageLightbox(source: HTMLImageElement) {
  const dialog = document.createElement("dialog")
  dialog.className = "image-lightbox"
  dialog.setAttribute("aria-label", label("zoom"))
  const header = document.createElement("header")
  const title = document.createElement("strong")
  title.textContent = source.alt.trim() || label("zoom")
  const dimensions = document.createElement("span")
  const stage = document.createElement("div")
  stage.className = "lightbox-stage"
  const image = new Image()
  image.alt = source.alt
  image.draggable = false
  image.hidden = true
  const toolbar = document.createElement("footer")
  const percent = document.createElement("output")

  function button(name: string, action: () => void, text?: string) {
    const item = document.createElement("button")
    item.type = "button"
    item.dataset.tip = name
    item.setAttribute("aria-label", name)
    item.append(text ?? toolIcon(name))
    item.onclick = action
    return item
  }

  const close = button(t("close"), () => dialog.close())
  const minus = button(t("imageZoomOut"), () => zoom(0.8))
  const plus = button(t("imageZoomIn"), () => zoom(1.25))
  const fit = button(t("imageFit"), () => reset(true))
  const actual = button(t("imageSize"), () => reset(false), "1:1")
  header.append(title, dimensions, close)
  stage.append(image)
  toolbar.append(minus, percent, plus, fit, actual)
  dialog.append(header, stage, toolbar)

  let scale = 1, x = 0, y = 0, fitting = true
  let drag: { id: number; x: number; y: number } | null = null
  const fitScale = () => Math.min(4, stage.clientWidth / image.naturalWidth, stage.clientHeight / image.naturalHeight)
  const minimum = () => Math.min(0.1, fitScale())

  function paint() {
    if (!image.naturalWidth || !stage.clientWidth || !stage.clientHeight) return
    if (fitting) scale = fitScale()
    const width = image.naturalWidth * scale, height = image.naturalHeight * scale
    const dx = Math.max(0, (width - stage.clientWidth) / 2)
    const dy = Math.max(0, (height - stage.clientHeight) / 2)
    x = clamp(x, dx, -dx)
    y = clamp(y, dy, -dy)
    image.style.width = width + "px"
    image.style.height = height + "px"
    image.style.transform = "translate(" + x + "px," + y + "px)"
    image.hidden = false
    stage.classList.toggle("pannable", !!(dx || dy))
    percent.value = Math.max(1, Math.round(scale * 100)) + "%"
    minus.disabled = scale <= minimum()
    plus.disabled = scale >= 8
    fit.setAttribute("aria-pressed", String(fitting))
    actual.setAttribute("aria-pressed", String(!fitting && scale === 1))
  }

  function reset(auto: boolean) {
    fitting = auto
    scale = 1
    x = y = 0
    paint()
  }

  function zoom(factor: number, px = 0, py = 0) {
    if (!image.naturalWidth) return
    const next = clamp(scale * factor, 8, minimum())
    fitting = false
    x = px + (x - px) * next / scale
    y = py + (y - py) * next / scale
    scale = next
    paint()
  }

  stage.onwheel = event => {
    event.preventDefault()
    event.stopPropagation()
    const rect = stage.getBoundingClientRect()
    const delta = event.deltaY * (event.deltaMode ? 16 : 1)
    zoom(Math.exp(-clamp(delta, 150, -150) * 0.002), event.clientX - rect.left - rect.width / 2,
      event.clientY - rect.top - rect.height / 2)
  }
  image.ondblclick = () => reset(!fitting)
  image.onpointerdown = event => {
    if (event.button || !event.isPrimary || !stage.classList.contains("pannable")) return
    image.setPointerCapture(event.pointerId)
    drag = { id: event.pointerId, x: event.clientX - x, y: event.clientY - y }
  }
  image.onpointermove = event => {
    if (drag?.id !== event.pointerId) return
    x = event.clientX - drag.x
    y = event.clientY - drag.y
    paint()
  }
  image.onlostpointercapture = () => { drag = null }
  dialog.onkeydown = event => {
    event.stopPropagation()
    switch (event.key) {
      case "+": case "=": zoom(1.25); break
      case "-": zoom(0.8); break
      case "0": reset(true); break
      case "1": reset(false); break
      default: return
    }
    event.preventDefault()
  }
  dialog.onclick = event => {
    if (event.target === dialog || event.target === stage) dialog.close()
  }
  image.onload = () => {
    dimensions.textContent = image.naturalWidth + " × " + image.naturalHeight
    paint()
  }
  image.onerror = () => {
    stage.textContent = t("badImage")
    toolbar.hidden = true
  }
  const observer = new ResizeObserver(paint)
  dialog.onclose = () => {
    observer.disconnect()
    dialog.remove()
  }
  document.body.append(dialog)
  dialog.showModal()
  observer.observe(stage)
  image.src = source.currentSrc || source.src
}

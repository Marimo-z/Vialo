import { restoreZoom } from "./zoom"
import { StrictMode } from "react"
import { createRoot } from "react-dom/client"
import { App } from "./App"
import { bindLocaleReader } from "./i18n"
import { bindDomTips } from "./lib/domTip"
import { useWorkspace } from "./store"
import "./styles.css"

bindLocaleReader(() => useWorkspace.getState().locale)
bindDomTips()
restoreZoom()

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)

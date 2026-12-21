import { restoreZoom } from "./zoom"
import { StrictMode } from "react"
import { createRoot } from "react-dom/client"
import { App } from "./App"
import { bindLocaleReader } from "../shared/i18n"
import { bindDomTips } from "../shared/lib/domTip"
import { useWorkspace } from "../features/workspace/store"
import "./base.css"
import "../features/sidebar/sidebar.css"
import "./styles.css"

bindLocaleReader(() => useWorkspace.getState().locale)
bindDomTips()
restoreZoom()

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)

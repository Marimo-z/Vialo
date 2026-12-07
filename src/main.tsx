import { StrictMode } from "react"
import { createRoot } from "react-dom/client"
import { App } from "./App"
import { bindLocaleReader } from "./i18n"
import { useWorkspace } from "./store"
import "katex/dist/katex.min.css"
import "./styles.css"

bindLocaleReader(() => useWorkspace.getState().locale)

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)

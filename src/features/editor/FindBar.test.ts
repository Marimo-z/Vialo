/** @vitest-environment jsdom */
import { createElement } from "react"
import { flushSync } from "react-dom"
import { createRoot } from "react-dom/client"
import { expect, it } from "vitest"
import { t } from "../../shared/i18n"
import { useWorkspace } from "../workspace/store"
import { FindBar } from "./FindBar"

it("keeps navigation and replacement disabled without matches in either mode", () => {
  const { readOnlyMode, findOpen, replaceOpen } = useWorkspace.getState()
  const host = document.createElement("div")
  const root = createRoot(host)
  try {
    useWorkspace.setState({ readOnlyMode: false, findOpen: true, replaceOpen: true })
    flushSync(() => root.render(createElement(FindBar)))
    const [query, replacement] = host.querySelectorAll("input")
    const buttons = [...host.querySelectorAll("button")]
    const replaceButtons = buttons.filter((button) => [t("replaceOne"), t("replaceAll")].includes(button.textContent!))
    expect(replaceButtons).toHaveLength(2)
    for (const readOnly of [true, false]) {
      flushSync(() => useWorkspace.getState().setReadOnlyMode(readOnly))
      expect(query.disabled).toBe(false)
      expect(replacement.disabled).toBe(readOnly)
      for (const button of buttons) {
        const navigation = [t("findNext"), t("findPrev")].includes(button.getAttribute("aria-label") ?? "")
        expect(button.disabled).toBe(navigation || replaceButtons.includes(button))
      }
    }
  } finally {
    root.unmount()
    useWorkspace.setState({ readOnlyMode, findOpen, replaceOpen })
  }
})

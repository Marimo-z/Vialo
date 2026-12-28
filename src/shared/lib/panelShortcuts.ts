const mac = typeof navigator !== "undefined" && /mac/i.test(navigator.platform)
export const replaceShortcut = mac ? "⌥⌘F" : "Ctrl+H"
const prefix = mac ? "⇧⌘" : "Ctrl+Shift+"

export const reopenShortcut = prefix + "T"
export const sidebarShortcut = prefix + "B"
export const aiPanelShortcut = prefix + "A"

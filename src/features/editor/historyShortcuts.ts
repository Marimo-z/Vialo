const mac = typeof navigator !== "undefined" && /mac/i.test(navigator.platform)

export const undoShortcut = mac ? "⌘Z" : "Ctrl+Z"
export const redoShortcut = mac ? "⇧⌘Z" : "Ctrl+Shift+Z"
export const redoHelp = mac ? redoShortcut : redoShortcut + " / Ctrl+Y"

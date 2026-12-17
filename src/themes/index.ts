export const palettes = {
  light: ["paper", "pure", "sage"],
  dark: ["dusk", "ocean", "ink"],
} as const

export type ThemePalettes = { [Mode in keyof typeof palettes]: typeof palettes[Mode][number] }
export type PaletteId = ThemePalettes[keyof ThemePalettes]
export const defaultPalettes: ThemePalettes = { light: "paper", dark: "dusk" }

export function restorePalettes(saved?: Partial<Record<keyof ThemePalettes, string>>): ThemePalettes {
  return {
    light: palettes.light.find(id => id === saved?.light) ?? defaultPalettes.light,
    dark: palettes.dark.find(id => id === saved?.dark) ?? defaultPalettes.dark,
  }
}

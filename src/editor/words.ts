export function countText(text: string): { words: number; chars: number } {
  const withoutFrontMatter = text.replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n?/, "")
  const withoutCode = withoutFrontMatter.replace(/```[\s\S]*?```/g, " ").replace(/~~~[\s\S]*?~~~/g, " ")
  const withoutImages = withoutCode.replace(/!\[[^\]]*]\([^)]*\)/g, " ")
  const cleaned = withoutImages
    .replace(/\[([^\]\n]+)\]\((?:[^()\n]|\([^()\n]*\))*\)/g, "$1")
    .replace(/^[ \t]*(?:\d+[.)]|[-+*])[ \t]+(?:\[[ xX]\][ \t]+)?/gm, "")
    .replace(/[#>*_~\-`[\]()]/g, " ")
  const chars = Array.from(cleaned.replace(/\s/g, "")).length
  const cjk = cleaned.match(/[\p{Script=Han}]/gu)?.length ?? 0
  const words = cleaned.match(/[A-Za-z0-9]+(?:['’][A-Za-z0-9]+)*/g)?.length ?? 0
  return { words: cjk + words, chars }
}

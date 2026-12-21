import { it, expect } from "vitest"
import { compareDraft } from "./diff"

it.each([
  ["开始😀阅读\n\n**正文**", "开始🙂写作\n\n**正文**"],
  ["", "新增"], ["删除", ""], ["相同", "相同"],
  ["开头" + "a".repeat(12000), "开头" + "b".repeat(12000)],
])("reconstructs both exact Markdown strings #%#", (original, draft) => {
  const changes = compareDraft(original, draft)
  expect(changes.map(change => change.before).join("")).toBe(original)
  expect(changes.map(change => change.after).join("")).toBe(draft)
})

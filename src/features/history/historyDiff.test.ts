import { expect, it } from "vitest"
import { historyDiff } from "./historyDiff"

it.each(["正文。".repeat(4000), "重复段落。\n".repeat(2000)])("separates distant edits %#", body => {
  const delta = historyDiff("甲" + body + "乙", "丙" + body + "丁")
  expect(delta.filter(x => x.before !== x.after)).toEqual([{before:"甲",after:"丙"},{before:"乙",after:"丁"}])
})

it.each([["","追加"],["删除",""],["原文","原文"],["A\n" + "字\n".repeat(800), "新行\nA\n" + "字\n".repeat(800)]])("preserves both documents %#", (a,b) => {
  const delta = historyDiff(a,b)
  expect(delta.map(x=>x.before).join("")).toBe(a)
  expect(delta.map(x=>x.after).join("")).toBe(b)
})

it("finds the body of a long paragraph after an insertion at the start", () => {
  const body = Array.from({ length: 3000 }, (_, i) => "第" + i + "项。").join("")
  const delta = historyDiff(body + "结束", "摘要。" + body + "修订版")
  expect(delta.filter(x => x.before !== x.after)).toHaveLength(2)
  expect(delta.filter(x => x.before === x.after).map(x => x.before).join("")).toBe(body)
})

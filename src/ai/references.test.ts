import { expect, it } from "vitest"
import { excerpts, referenceText } from "./references"

it("redistributes unused space without splitting emoji or modifying originals",()=>{
  const files=[{name:"long",text:"abc😀de"},{name:"short",text:"中"}]
  const items=excerpts(files,5)
  expect(items.map(i=>i.text)).toEqual(["abc","中"])
  expect(files[0].text).toBe("abc😀de")
})
it("sends only the reviewed excerpts",()=>{
  const files=excerpts([{name:"one",text:"old"},{name:"two",text:"removed"}])
  files.splice(1)
  files[0].text="edited"
  expect(referenceText(files)).toBe("### one\nedited")
})

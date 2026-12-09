import { describe, expect, it } from "vitest"
import { localImageTarget, noteImageEdits, relocateImages } from "./noteResources"

describe("portable note images", () => {
  it("only replaces real image destinations, preserving titles, brackets, fragments and HTML", () => {
    const text = [
      "---", 'title: "![header](ignored.png)"', "---", "",
      "📚 ![a [nested]](<a/plot one.png> 'Title') and [link](link.png)",
      "![b](b/plot\\(2\\).png) `![example](code.png)`",
      "![one][Full] ![collapsed][] ![short]", "",
      "[full]:", '  <a/full%23icon.svg#view> "cap"', "[collapsed]: c.png", "[short]: s.png",
      "[unused]: secret.png", "[FULL]: duplicate.png", "",
      '<p><IMG data-src="wrong.png" alt=" src=fake.png > " SRC=\'x&#32;&amp;y.png\'><img src=z.jpg></p>', "",
      "<!-- <img src=comment.jpg> -->", "", "    ![example](ignore.png)", "",
      "```md", "<img src=ignored.jpg>", "![example](ignore.png)", "```", "",
      "![web](https://a.com/image.png) ![inline](data:image/png;base64,AAA) ![abs](C:/img.png)",
    ].join("\n")
    const edits = noteImageEdits(text)
    expect(edits.map(e => e.source)).toEqual([
      "a/plot one.png", "b/plot(2).png", "a/full#icon.svg", "c.png", "s.png", "x &y.png", "z.jpg",
    ])
    const names = new Map(edits.map((e, i) => [e.source, `assets/img-${i}.png`]))
    const result = relocateImages(text, edits, names)
    expect(result).toBe(text.replace("a/plot one.png", "assets/img-0.png")
      .replace("b/plot\\(2\\).png", "assets/img-1.png").replace("a/full%23icon.svg", "assets/img-2.png")
      .replace("[collapsed]: c.png", "[collapsed]: assets/img-3.png")
      .replace("[short]: s.png", "[short]: assets/img-4.png")
      .replace("x&#32;&amp;y.png", "assets/img-5.png").replace("src=z.jpg", "src=assets/img-6.png"))
  })

  it("keeps in-flight prose, deletion and changed URLs, relocating only surviving references", () => {
    const names = new Map([["a/plot.png", "assets/plot.png"], ["b/plot.png", "assets/plot-2.png"]])
    const live = "new text ![A](edited.png)\n`![B](b/plot.png)`\n![B][b]\n\n[b]: b/plot.png\n"
    expect(relocateImages(live, noteImageEdits(live), names)).toBe(live.replace("[b]: b/plot.png", "[b]: assets/plot-2.png"))
  })

  it("distinguishes URL suffixes, native paths and remote sources", () => {
    expect(localImageTarget("icons/a%23b.svg?q=2#logo", true)).toEqual({ source: "icons/a#b.svg", suffix: "?q=2#logo" })
    for (const url of ["https://a/b.png", "data:image/png;base64,x", "//server/img.png", "C:/img.png", "/a.png", "file:///a.png"])
      expect(localImageTarget(url, true)).toBeNull()
    expect(localImageTarget("file:///C:/plot%201.png", false)?.source).toBe("C:/plot 1.png")
  })
})

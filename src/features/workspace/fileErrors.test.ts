import { describe, expect, it } from "vitest"
import { isLikelyMissing } from "./fileErrors"

describe("missing file detection", () => {
  it.each(["missing", "missing-folder", "open failed (os error 2)", "No such file"])(
    "recognizes %s", message => expect(isLikelyMissing(message)).toBe(true),
  )

  it.each(["Not a directory (os error 20)", "Is a directory (os error 21)", "Access denied"])(
    "does not detach a tab for %s", message => expect(isLikelyMissing(message)).toBe(false),
  )
})

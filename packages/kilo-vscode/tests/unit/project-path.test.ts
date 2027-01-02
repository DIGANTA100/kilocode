// kilocode_change - new file (CannonBolt): files in the conversation are named as seen from the project
import { describe, expect, it } from "bun:test"
import { relativizeProjectPath } from "../../../kilo-ui/src/components/project-path"

describe("paths in tool cards", () => {
  it("are relative to the project, whichever way Windows spells its folder", () => {
    for (const root of ["C:\\work\\shop", "c:\\work\\shop", "c:/work/shop/", "C:\\Work\\Shop/"]) {
      expect(relativizeProjectPath("C:/work/shop/src/", root), root).toBe("src/")
      expect(relativizeProjectPath("C:\\work\\shop\\src\\cart.js", root), root).toBe("src\\cart.js")
      expect(relativizeProjectPath("C:/work/shop/", root), root).toBe("")
    }
  })

  it("keep the whole path of a file elsewhere", () => {
    expect(relativizeProjectPath("C:/work/shop-old/a.js", "c:\\work\\shop")).toBe("C:/work/shop-old/a.js")
    expect(relativizeProjectPath("/etc/hosts", "/work/shop")).toBe("/etc/hosts")
  })

  it("tell case apart where the system does", () => {
    expect(relativizeProjectPath("/work/shop/src", "/work/shop")).toBe("src")
    expect(relativizeProjectPath("/Work/shop/src", "/work/shop")).toBe("/Work/shop/src")
  })

  it("leave paths alone without a project folder", () => {
    expect(relativizeProjectPath("/a/b", undefined)).toBe("/a/b")
    expect(relativizeProjectPath("/a/b", "/")).toBe("/a/b")
    expect(relativizeProjectPath("", "/a")).toBe("")
  })
})

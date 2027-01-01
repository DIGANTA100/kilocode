// kilocode_change - new file (CannonBolt): every corner in the agent comes from one scale (the design tokens).
import { describe, expect, it } from "bun:test"
import { Glob } from "bun"
import * as fs from "fs"
import * as path from "path"

const packages = path.join(import.meta.dir, "../../..")
const read = (file: string) => fs.readFileSync(path.join(packages, file), "utf8")
const list = (dir: string, pattern: string) =>
  [...new Glob(pattern).scanSync(path.join(packages, dir))].map((file) =>
    path.posix.join(dir, file.replaceAll("\\", "/")),
  )

/** Corner values of 3 px and more that are written out instead of taken from the scale. */
function raw(files: string[], from = 3) {
  return files.flatMap((file) =>
    [...read(file).matchAll(/border(?:-(?:top|bottom)-(?:left|right))?-radius"?:\s*"?([^;}"]+)/g)]
      .filter((rule) => !rule[1]!.includes("calc("))
      .filter((rule) =>
        [...rule[1]!.matchAll(/(?<![\w.-])([\d.]+)(px|rem)/g)].some(
          (value) => Number(value[1]) * (value[2] === "rem" ? 16 : 1) >= from,
        ),
      )
      .map((rule) => `${file}: ${rule[1]!.trim()}`),
  )
}

describe("the corner scale", () => {
  it("is the design tokens' scale", () => {
    const globals = read("kilo-ui/src/styles/globals.css")
    const tokens = read("kilo-vscode/webview-ui/src/styles/cannonbolt-tokens.css")
    for (const step of ["xs", "sm", "md", "lg", "xl", "2xl", "pill"]) {
      const value = new RegExp(`--cannonbolt-radius-${step}: (\\d+px);`).exec(tokens)?.[1]
      expect(value, step).toBeDefined()
      expect(globals).toContain(`--radius-${step}: var(--cannonbolt-radius-${step}, ${value});`)
    }
  })

  it("gives the agent's own parts their corners", () => {
    const files = [...list("kilo-vscode/webview-ui", "**/*.css"), ...list("kilo-vscode/webview-ui", "**/*.tsx")]
    expect(files.length).toBeGreaterThan(100)
    expect(raw(files.filter((file) => !file.includes(".stories.")))).toEqual([])
  })

  it("gives the kit's buttons, fields, menus and dialogs theirs", () => {
    expect(raw(list("kilo-ui/src/components", "*.css"), 2)).toEqual([])
  })
})

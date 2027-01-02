// kilocode_change - new file (CannonBolt): labels are in plain words, and session tabs are the editor's rounded tabs
import { describe, expect, it } from "bun:test"
import { readdirSync, readFileSync } from "node:fs"
import path from "node:path"

const root = path.join(import.meta.dir, "..", "..")
const webview = path.join(root, "webview-ui")
const sheets = [webview, path.join(root, "..", "kilo-ui", "src", "components")].flatMap((dir) =>
  readdirSync(dir, { recursive: true, encoding: "utf8" })
    .filter((file) => file.endsWith(".css"))
    .map((file) => path.join(dir, file)),
)

// The body of the first rule whose selector is exactly this.
function rule(file: string, selector: string) {
  const css = readFileSync(path.join(webview, file), "utf8").replaceAll("\r\n", "\n")
  const start = css.indexOf(`\n${selector} {\n`)
  expect(start).toBeGreaterThan(-1)
  return css.slice(start, css.indexOf("\n}", start))
}

describe("plain labels", () => {
  it("no stylesheet turns a label into capitals", () => {
    expect(sheets.length).toBeGreaterThan(30)
    const loud = sheets.filter((file) => /text-transform:\s*uppercase/.test(readFileSync(file, "utf8")))
    expect(loud.map((file) => path.relative(root, file))).toEqual([])
  })

  it("no language writes a heading in capitals", () => {
    const dir = path.join(webview, "agent-manager", "i18n")
    const keys = ["section.sessions", "projects", "hoverCard.branch", "sidebarSearch.contexts", "splash.eyebrow"]
    for (const file of readdirSync(dir).filter((name) => name.endsWith(".ts"))) {
      const text = readFileSync(path.join(dir, file), "utf8")
      for (const key of keys) {
        const value = text.split(`"agentManager.${key}": "`)[1]?.split('"')[0] ?? ""
        expect(value, `${file} ${key}`).not.toBe("")
        if (value.toLowerCase() === value.toUpperCase()) continue // a script without capitals
        expect(value, `${file} ${key}`).not.toBe(value.toUpperCase())
      }
    }
  })
})

describe("session tabs", () => {
  for (const [file, scope] of [
    ["agent-manager/agent-manager.css", ""],
    ["src/styles/session-tabs.css", ".session-tab-bar "],
  ] as const) {
    it(`are rounded and take the editor's tab colours (${file})`, () => {
      expect(rule(file, `${scope}.am-tab`)).toContain("border-radius: var(--cannonbolt-radius-md)")
      const active = rule(file, `${scope}.am-tab-active,\n${scope}.am-tab-active:hover`)
      expect(active).toContain("--vscode-tab-activeBackground")
      expect(active).toContain("--vscode-tab-activeForeground")
      expect(active).not.toContain("border-bottom-color")
    })
  }

  it("grow to their full width where there is room", () => {
    const list = rule(
      "src/styles/session-tabs.css",
      ".am-tab-list,\n.session-tab-bar .am-tab-list,\n.am-inspector-tablist",
    )
    expect(list).toContain("width: calc(var(--tab-count, 1) * var(--am-tab-max-width))")
    expect(list).toContain("min-width: 0")
  })

  it("keep a space around each tab, so the strip shows between them", () => {
    expect(rule("src/styles/session-tabs.css", ".am-tab-sortable,\n.session-tab-bar .am-tab-sortable")).toContain(
      "padding: 4px 2px",
    )
  })
})

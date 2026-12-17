// kilocode_change - new file (CannonBolt AG-013): the "Rules in use" list in the Rules subtab.
import { describe, expect, it } from "bun:test"
import { ruleRows } from "../../webview-ui/src/components/settings/rules-in-use"

describe("ruleRows", () => {
  it("lists project rules before global ones, in the order the agent reads them", () => {
    const rows = ruleRows([
      { path: "/home/me/.config/kilo/AGENTS.md", scope: "global" },
      { path: "/repo/AGENTS.md", scope: "project" },
      { path: "/repo/.cannonbolt/rules/style.md", scope: "project" },
    ])
    expect(rows.map((row) => row.path)).toEqual([
      "/repo/AGENTS.md",
      "/repo/.cannonbolt/rules/style.md",
      "/home/me/.config/kilo/AGENTS.md",
    ])
  })

  it("splits each path into the file name and its folder, for POSIX and Windows paths", () => {
    expect(ruleRows([{ path: "/repo/.cannonbolt/rules/style.md", scope: "project" }])[0]).toMatchObject({
      name: "style.md",
      folder: "/repo/.cannonbolt/rules",
    })
    expect(ruleRows([{ path: "C:\\work\\repo\\AGENTS.md", scope: "project" }])[0]).toMatchObject({
      name: "AGENTS.md",
      folder: "C:\\work\\repo",
    })
  })

  it("is empty when nothing is loaded", () => {
    expect(ruleRows([])).toEqual([])
  })
})

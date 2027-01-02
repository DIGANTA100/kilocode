// kilocode_change - new file (CannonBolt): reduced motion stops everything, and one scale times the rest
// BRANDING.md "Motion": under reduced motion every transition and loop stops and the end state shows at once.
import { describe, expect, it } from "bun:test"
import { readdirSync, readFileSync } from "node:fs"
import { join } from "node:path"
import { fixture } from "../fixtures/run"

const ROOT = join(import.meta.dir, "../../webview-ui")
const read = (file: string) => readFileSync(join(ROOT, file), "utf8").replace(/\/\*[\s\S]*?\*\//g, "")
const pages = [
  "agent-manager/index.tsx",
  "browser-tab/index.tsx",
  "diff-viewer/index.tsx",
  "diff-virtual/index.tsx",
  "documents/index.tsx",
  "marketplace/MarketplaceApp.tsx",
  "settings/index.tsx",
  "src/App.tsx",
]

describe("reduced motion", () => {
  const brand = read("src/styles/brand.css").replace(/\s+/g, " ")
  const still = (selector: string) => {
    const at = brand.indexOf(selector)
    expect(at, selector).toBeGreaterThanOrEqual(0)
    const rule = brand.slice(at, brand.indexOf("}", at))
    // Not `animation: none`: removing a worktree row and the tool cards wait for an animation to end.
    for (const line of [
      "animation-duration: 0.01ms !important",
      "animation-iteration-count: 1 !important",
      "transition-duration: 0.01ms !important",
    ])
      expect(rule).toContain(line)
  }

  it("stops every transition and loop for the system's setting and for the editor's own", () => {
    still("@media (prefers-reduced-motion: reduce) { *, *::before, *::after {")
    still("body.vscode-reduce-motion *, body.vscode-reduce-motion *::before, body.vscode-reduce-motion *::after {")
  })

  it("reaches every page of the agent", () => {
    expect(read("src/styles/chat.css")).toContain('@import "./brand.css"')
    for (const page of pages) expect(read(page), page).toContain("styles/chat.css")
  })

  it("reaches the movements that scripts make, also when the setting changes", () => fixture("reduced-motion"), 60_000)
})

describe("the Agent Manager's motion", () => {
  const files = readdirSync(join(ROOT, "agent-manager"), { recursive: true })
    .map(String)
    .filter((file) => file.endsWith(".css"))

  it("times every transition and animation in agent-manager.css with the tokens", () => {
    const raw = read("agent-manager/agent-manager.css")
      .split(/[;{}]/)
      .map((line) => line.trim().replace(/\s+/g, " "))
      .filter((line) => /^(transition|animation):/.test(line) && /(?<![\w.-])[\d.]+m?s\b/.test(line))
      // A deleted worktree's row leaves in steps that are timed to each other.
      .filter((line) => !line.startsWith("animation: am-worktree-"))
    expect(raw).toEqual([])
  })

  it("loops at the calm pace everywhere", () => {
    const loops = files.flatMap((file) =>
      [...read(`agent-manager/${file}`).matchAll(/animation:[^;}]*infinite/g)].map((m) => ({ file, rule: m[0] })),
    )
    expect(loops.length).toBeGreaterThan(5)
    expect(loops.filter((item) => !item.rule.includes("var(--cannonbolt-motion-loop)"))).toEqual([])
  })
})

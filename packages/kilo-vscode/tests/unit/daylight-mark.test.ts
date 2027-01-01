// kilocode_change - new file (CannonBolt UX-012): the CannonBolt mark reads in light themes too
import { describe, expect, it } from "bun:test"
import { readFileSync } from "node:fs"
import path from "node:path"

const icons = path.resolve(import.meta.dir, "../../assets/icons")
const read = (file: string) => readFileSync(path.join(icons, file), "utf8")

const luminance = (hex: string) => {
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
  const lin = (c: number) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b)
}
const contrast = (a: string, b: string) => {
  const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p)
  return (x + 0.05) / (y + 0.05)
}

// The traced mark is many paths; the colour drawn with the most path data is the mark itself, the rest is shading.
function mainColour(svg: string) {
  const weight = new Map<string, number>()
  for (const m of svg.matchAll(/<path d="([^"]*)" fill="#([0-9A-Fa-f]{6})"/g))
    weight.set(m[2].toUpperCase(), (weight.get(m[2].toUpperCase()) ?? 0) + m[1].length)
  return [...weight.entries()].sort((a, b) => b[1] - a[1])[0][0]
}

// Daylight's and Obsidian's surfaces behind tabs, menus and the agent's welcome (cannonbolt-core/themes/tokens/tokens.json)
const DAYLIGHT = ["FFFFFF", "FAFAFA", "F4F4F5", "EFEFF1"]
const OBSIDIAN = ["0C0C0E", "111113", "17171A", "1B1B1E"]

describe("the CannonBolt mark in light and dark themes", () => {
  it("light themes get a dark mark, so tab, menu and welcome icons don't vanish on white", () => {
    const mark = mainColour(read("kilo-light.svg"))
    for (const bg of DAYLIGHT) expect(contrast(mark, bg)).toBeGreaterThanOrEqual(4.5)
  })

  it("dark themes keep the light mark", () => {
    const mark = mainColour(read("kilo-dark.svg"))
    for (const bg of OBSIDIAN) expect(contrast(mark, bg)).toBeGreaterThanOrEqual(4.5)
  })

  it("the agent's welcome swaps the mark with the theme, not once when it opens", () => {
    const webview = path.resolve(import.meta.dir, "../../webview-ui/src")
    const tsx = readFileSync(path.join(webview, "components/chat/WelcomeEmptyState.tsx"), "utf8")
    const logo = tsx.slice(tsx.indexOf("export const KiloLogo"), tsx.indexOf("export const WelcomeEmptyState"))
    expect(logo).not.toContain("classList.contains")
    expect(logo).toContain('class="kilo-mark-dark" src={`${icons}/kilo-dark.svg`}')
    expect(logo).toContain('class="kilo-mark-light" src={`${icons}/kilo-light.svg`}')
    const css = readFileSync(path.join(webview, "styles/welcome.css"), "utf8").replace(/\s+/g, " ")
    expect(css).toContain(
      ".kilo-logo .kilo-mark-light, .vscode-light .kilo-logo .kilo-mark-dark, .vscode-high-contrast-light .kilo-logo .kilo-mark-dark { display: none; }",
    )
    expect(css).toContain(
      ".vscode-light .kilo-logo .kilo-mark-light, .vscode-high-contrast-light .kilo-logo .kilo-mark-light { display: block; }",
    )
  })

  it("the activity bar gets the mark, not a filled square: it uses only the icon's transparency", () => {
    const root = path.resolve(import.meta.dir, "../..")
    const bar = JSON.parse(readFileSync(path.join(root, "package.json"), "utf8")).contributes.viewsContainers
      .activitybar
    expect(bar.map((item: { icon: string }) => item.icon)).toEqual(["assets/icons/agent-activity.svg"])
    const svg = read("agent-activity.svg")
    const paths = (text: string) => [...text.matchAll(/<path d="([^"]*)"/g)].map((m) => m[1])
    expect(paths(svg)).toEqual(paths(read("kilo-dark.svg")))
    expect(svg).not.toMatch(/<(rect|image)\b/)
  })

  it("the light mark is the same drawing as the dark one", () => {
    const paths = (svg: string) => [...svg.matchAll(/<path d="([^"]*)"/g)].map((m) => m[1])
    expect(paths(read("kilo-light.svg"))).toEqual(paths(read("kilo-dark.svg")))
  })
})

// kilocode_change - new file (CannonBolt AG-018): the thinking indicator follows the motion tokens
// While the agent works, the dock shows a spinner, the current step (shimmering, rewritten in place when
// the step changes) and a timer. Its timing comes from CannonBolt's motion tokens (tokens.json, UX-008),
// its spinner takes the brand accent, and it stands still for anyone who asks for reduced motion.
import { describe, expect, it } from "bun:test"
import { readFileSync } from "node:fs"
import path from "node:path"

const ROOT = path.resolve(import.meta.dir, "../..")
const REPO = path.resolve(ROOT, "../..")
const read = (file: string) => readFileSync(file, "utf-8")
const strip = (css: string) => css.replace(/\/\*[\s\S]*?\*\//g, "")

const layout = strip(read(path.join(ROOT, "webview-ui/src/styles/chat-layout.css")))
const tokens = read(path.join(ROOT, "webview-ui/src/styles/cannonbolt-tokens.css"))

// The indicator's rules: from the `.working-indicator` block to the end of its reduced-motion block.
const start = layout.indexOf(".working-indicator {")
const reduced = layout.indexOf("@media (prefers-reduced-motion: reduce)", start)
const section = layout.slice(start, layout.indexOf("\n}", layout.indexOf(".working-status-line[data-old]", reduced)))

function rule(selector: string) {
  const at = section.indexOf(`${selector} {`)
  expect(at, `${selector} is styled`).toBeGreaterThanOrEqual(0)
  return section.slice(at, section.indexOf("}", at))
}

function token(name: string) {
  const value = tokens.match(new RegExp(`--cannonbolt-motion-${name}:\\s*([^;]+);`))?.[1]
  expect(value, `--cannonbolt-motion-${name} is generated`).toBeDefined()
  return value!
}

describe("thinking indicator motion", () => {
  it("takes its glide, fade and easing from the motion tokens", () => {
    const vars = rule(".working-indicator")
    expect(vars).toContain("--working-status-glide: var(--cannonbolt-motion-glide)")
    expect(vars).toContain("--working-status-fade: var(--cannonbolt-motion-slow)")
    expect(vars).toContain("--working-status-ease: var(--cannonbolt-motion-ease)")
  })

  it("writes no duration or curve of its own", () => {
    // a bare keyword only: not part of a variable name (`--x-ease`) or a function (`linear-gradient(`)
    const own = [
      ...section.matchAll(
        /\b(?!0m?s\b)\d+(?:\.\d+)?m?s\b|cubic-bezier\(|(?<![\w-])(?:ease-in-out|ease-in|ease-out|ease|linear)(?![\w(-])/g,
      ),
    ]
    expect(own.map((m) => m[0])).toEqual([])
  })

  it("keeps the motion tokens in the Agent Manager, whose button timing wins over the row's", () => {
    // Same specificity as `.working-indicator-scroll[data-component="button"]`, and it loads later.
    const manager = strip(read(path.join(ROOT, "webview-ui/agent-manager/agent-manager.css")))
    const at = manager.indexOf('.am-layout :is(button, [role="button"], a, [data-component="icon-button"]) {')
    expect(at).toBeGreaterThanOrEqual(0)
    const block = manager.slice(at, manager.indexOf("}", at))
    expect(block).toContain("transition-duration: var(--cannonbolt-motion-fast)")
    expect(block).toContain("transition-timing-function: var(--cannonbolt-motion-ease)")
  })

  it("sweeps the step label at the loop pace", () => {
    expect(rule('.working-status [data-component="text-shimmer"]')).toContain(
      "--text-shimmer-duration: var(--cannonbolt-motion-loop)",
    )
  })

  it("draws the spinner in the brand accent", () => {
    expect(rule('.working-indicator [data-component="spinner"]')).toContain("color: var(--cannonbolt-accent)")
  })

  it("releases the width lock only after the glide and the outgoing fade end", () => {
    const swap = Number(
      read(path.join(ROOT, "webview-ui/src/components/shared/StatusText.tsx")).match(/const SWAP = (\d+)/)?.[1],
    )
    expect(swap).toBeGreaterThan(parseInt(token("glide"), 10))
    expect(swap).toBeGreaterThan(parseInt(token("slow"), 10) * 0.75)
  })

  it("stands still with reduced motion", () => {
    const calm = section.slice(section.indexOf("@media (prefers-reduced-motion: reduce)"))
    expect(calm).toMatch(/\.working-status\s*\{\s*transition-duration:\s*0ms/)
    expect(calm).toMatch(/\.working-status-line\s*\{\s*animation:\s*none/)
    // the spinner and the shimmer stop in their own stylesheets
    expect(strip(read(path.join(REPO, "packages/kilo-ui/src/components/spinner.css")))).toMatch(
      /prefers-reduced-motion: reduce\)\s*\{\s*\[data-component="spinner"\] > \*\s*\{\s*animation: none !important/,
    )
    const shimmer = strip(read(path.join(REPO, "packages/ui/src/components/text-shimmer.css")))
    expect(shimmer.slice(shimmer.indexOf("prefers-reduced-motion: reduce"))).toMatch(/animation: none/)
  })
})

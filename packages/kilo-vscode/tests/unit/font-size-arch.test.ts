/**
 * Architecture test: webview font-size token usage.
 *
 * Kilo's VS Code webviews use the `cannonbolt.agent.fontSize` setting, not
 * VS Code editor font-size or raw pixel declarations. This keeps the Kilo UI
 * independently scalable across sidebar, settings, Agent Manager,
 * diff viewers, code blocks, and shared kilo-ui controls.
 */

import { describe, expect, it } from "bun:test"
import fs from "node:fs"
import path from "node:path"

const ROOT = path.resolve(import.meta.dir, "../..")
const REPO = path.resolve(ROOT, "../..")

const TARGETS = [
  path.join(ROOT, "webview-ui/src"),
  path.join(ROOT, "webview-ui/agent-manager"),
  path.join(ROOT, "webview-ui/marketplace"),
  path.join(ROOT, "webview-ui/diff-viewer"),
  path.join(ROOT, "webview-ui/diff-virtual"),
  path.join(REPO, "packages/kilo-ui/src/components"),
]

const WATCHED_PROVIDERS = [
  path.join(ROOT, "src/KiloProvider.ts"),
  path.join(ROOT, "src/diff/DiffViewerProvider.ts"),
  path.join(ROOT, "src/DiffVirtualProvider.ts"),
  path.join(ROOT, "src/MarketplacePanelProvider.ts"),
]

const ALLOWED_DIRS = new Set(["stories"])
const EXTENSIONS = new Set([".css", ".ts", ".tsx"])

// kilocode_change start (CannonBolt QA-020, UX-017): raw font sizes allowed per file. QA-020 listed the 200 that were
// there when this test joined CI (2026-12-17); UX-017 moved them all onto the font-size tokens, so none is left.
// A file with more than its count, or a file not listed, fails; so does one with fewer, until its count is
// lowered here, so the list only ever shrinks.
const KNOWN: Record<string, number> = {}
// kilocode_change end

const FORBIDDEN = [
  {
    name: "raw CSS font-size pixel value",
    pattern: /font-size\s*:\s*\d+(?:\.\d+)?px\b/g,
  },
  {
    name: "raw inline font-size pixel value",
    pattern: /["']font-size["']\s*:\s*["']\d+(?:\.\d+)?px["']/g,
  },
  {
    name: "numeric fontSize option",
    pattern: /\bfontSize\s*:\s*\d+(?:\.\d+)?\b/g,
  },
  {
    name: "direct VS Code font-size variable",
    pattern: /font-size\s*:\s*var\(--vscode-(?:editor-)?font-size\b[^)]*\)/g,
  },
  {
    name: "inline direct VS Code font-size variable",
    pattern: /["']font-size["']\s*:\s*["']var\(--vscode-(?:editor-)?font-size\b[^"']*["']/g,
  },
]

function collect(dir: string): string[] {
  const files: string[] = []
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.isDirectory() && ALLOWED_DIRS.has(entry.name)) continue
    const file = path.join(dir, entry.name)
    if (entry.isDirectory()) files.push(...collect(file))
    else if (EXTENSIONS.has(path.extname(entry.name))) files.push(file)
  }
  return files
}

function stripComments(src: string): string {
  return src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "")
}

function line(src: string, index: number): number {
  return src.slice(0, index).split("\n").length
}

function rel(file: string): string {
  return path.relative(REPO, file)
}

describe("webview font-size architecture", () => {
  it("does not use raw font-size pixels or VS Code editor font-size variables in runtime webview UI", () => {
    const violations: string[] = []
    const stale: string[] = [] // kilocode_change (CannonBolt QA-020)

    for (const file of TARGETS.flatMap(collect)) {
      const src = stripComments(fs.readFileSync(file, "utf-8"))
      // kilocode_change start (CannonBolt QA-020): a file within its KNOWN count passes
      const found: string[] = []
      for (const rule of FORBIDDEN) {
        for (const match of src.matchAll(rule.pattern)) {
          found.push(`${rel(file)}:${line(src, match.index ?? 0)} uses ${rule.name}: ${match[0]}`)
        }
      }
      const known = KNOWN[rel(file).split(path.sep).join("/")] ?? 0
      if (found.length > known) violations.push(...found)
      if (found.length < known) stale.push(`${rel(file)}: ${found.length} left, KNOWN says ${known}; lower it`)
      // kilocode_change end
    }

    expect(stale).toEqual([]) // kilocode_change (CannonBolt QA-020)
    expect(
      violations,
      `Use the Kilo webview font-size tokens instead of raw pixels or VS Code editor font-size variables.\n` +
        `Preferred tokens: var(--font-size-base), var(--font-size-small), or var(--kilo-font-size-N).\n\n` +
        violations.map((v) => `  - ${v}`).join("\n"),
    ).toEqual([])
  })

  it("scales answered questions with the tool output font", () => {
    const css = fs.readFileSync(path.join(REPO, "packages/kilo-ui/src/components/message-part.css"), "utf-8")
    const block = css.slice(css.indexOf('[data-component="question-answers"]'))
    expect(block.slice(0, block.indexOf('[data-slot="question-answer-item"]'))).toContain(
      "font-size: var(--kilo-font-size-12)",
    )
    expect(block.match(/\[data-slot="question-answer-item"\]\s*\{([^}]+)\}/)?.[1]).toContain("font-size: inherit")
  })

  it("uses scalable line heights in polished tool previews", () => {
    const files = [
      path.join(REPO, "packages/kilo-ui/src/components/basic-tool.css"),
      path.join(REPO, "packages/kilo-ui/src/components/message-part.css"),
    ]
    const violations = files.flatMap((file) => {
      const src = stripComments(fs.readFileSync(file, "utf-8"))
      return Array.from(
        src.matchAll(/line-height\s*:\s*\d+(?:\.\d+)?px\b/g),
        (match) => `${rel(file)}:${line(src, match.index ?? 0)}`,
      )
    })

    expect(violations).toEqual([])
  })

  it("injects and live-broadcasts the webview font-size setting to all webview providers", () => {
    const util = fs.readFileSync(path.join(ROOT, "src/utils.ts"), "utf-8")
    expect(util, "buildWebviewHtml must seed webview font tokens before app code runs").toContain("getWebviewFontSize")
    expect(util, "buildWebviewHtml must define scaled Kilo font tokens").toContain("--kilo-font-size-")

    const missing = WATCHED_PROVIDERS.filter((file) => !fs.readFileSync(file, "utf-8").includes("watchFontSizeConfig"))
    expect(
      missing.map(rel),
      `Webview providers that stay open must broadcast fontSizeChanged when cannonbolt.agent.fontSize changes.\n` +
        missing.map((file) => `  - ${rel(file)}`).join("\n"),
    ).toEqual([])
  })
})

// kilocode_change start - CannonBolt: at the largest font size (24) "Test" and other labels were cut off at the bottom
describe("heights grow with the font size", () => {
  it("has no text box or button whose height stays fixed while its text grows", () => {
    const fixed = collect(path.join(ROOT, "webview-ui"))
      .filter((file) => file.endsWith(".css"))
      .flatMap((file) =>
        [...stripComments(fs.readFileSync(file, "utf8")).matchAll(/([^{}]+)\{([^{}]*)\}/g)]
          .filter(([, , body]) => /(?<![-\w])font-size:\s*var\(--kilo-font-size-/.test(body))
          .filter(([, , body]) => {
            const height = Number(/(?<![-\w])height:\s*(\d+)px/.exec(body)?.[1] ?? 0)
            return height >= 16 && height < 100 // from one line of text up; taller ones are scrolling areas
          })
          .filter(([, , body]) => !/(?<![-\w])width:\s*\d+px/.test(body)) // a square holds an icon
          .map(([, name]) => `${path.basename(file)}: ${name.trim()}`),
      )
    expect(fixed).toEqual([])
  })

  it("lets the composer's row grow with its buttons, and its last button shrink in a narrow chat", () => {
    const css = stripComments(fs.readFileSync(path.join(ROOT, "webview-ui/src/styles/prompt-input.css"), "utf8"))
    const rule = (name: string) => css.slice(css.indexOf(`\n${name} {`)).split("}")[0]!
    expect(rule(".prompt-selectors")).toMatch(/\bmin-height: 24px/)
    expect(rule(".prompt-selectors")).not.toMatch(/(?<![-\w])height:/)
    expect(rule(".prompt-selector:has(.provider-model-trigger)")).toMatch(/flex: 0 1 auto;\s+min-width: 4em/)
  })
})
// kilocode_change end

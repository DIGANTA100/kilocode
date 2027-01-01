// kilocode_change - new file (CannonBolt): names and pictures of the editor and agent CannonBolt is built on
import { describe, expect, it } from "bun:test"
import { readdirSync, readFileSync } from "node:fs"
import { join } from "node:path"
import { defaultBase } from "../../webview-ui/agent-manager/project/default-base"

const packages = join(import.meta.dir, "../../..")
const read = (path: string) => readFileSync(join(packages, path), "utf8")

describe("what the agent shows and says is CannonBolt's", () => {
  it("ends a long diff with words, not with Kilo's mascot", () => {
    const marker = read("kilo-vscode/webview-ui/diff-viewer/DiffEndMarker.tsx")
    expect(marker).toContain("agentManager.review.endOfLongDiff")
    expect(marker).not.toContain("<svg")
    expect(read("kilo-vscode/webview-ui/agent-manager/agent-manager.css")).not.toContain("kiloman")
  })

  it("ships neither Kilo's animated mascot nor the player for it", () => {
    const files = (dir: string) =>
      readdirSync(join(packages, dir), { recursive: true, encoding: "utf8" }).filter(
        (file) => !/node_modules/.test(file),
      )
    const all = ["kilo-vscode/assets", "kilo-vscode/webview-ui", "kilo-vscode/src"].flatMap(files)
    expect(all.filter((file) => /lottie|AnimatedKiloLogo/i.test(file))).toEqual([])
    expect(read("kilo-vscode/package.json")).not.toContain("lottie")
  })

  it("names CannonBolt in the skill about its settings, which the agent quotes", () => {
    const skills = read("opencode/src/kilocode/skills/builtin.ts")
    const guide = read("opencode/src/kilocode/skills/kilo-config.md")
    expect(skills).toContain("Guide for CannonBolt Agent configuration")
    for (const text of [/description:\s*"([^"]+)"/.exec(skills)![1]!, guide]) {
      // File and folder names (kilo.json, .kilo/) are what they are.
      expect(text.match(/\bKilo\b|VS ?Code/g) ?? []).toEqual([])
    }
  })
})

describe("small things the eye trips over", () => {
  const styles = (dir: string) =>
    readdirSync(join(packages, dir), { recursive: true, encoding: "utf8" })
      .filter((file) => file.endsWith(".css") && !file.includes("node_modules"))
      .map((file) => read(join(dir, file)))

  it("keeps the dot of .env in front where a path is cut at its start", () => {
    // `direction: rtl` cuts a path at its start, and moves a leading dot to the end unless brand.css holds it.
    const cut = ["kilo-vscode/webview-ui", "ui/src", "kilo-ui/src"].flatMap(styles).flatMap((css) => {
      const lines = css.split(/\r?\n/)
      return lines.flatMap((line, i) => {
        if (!/^\s*direction:\s*rtl/.test(line)) return []
        const rule = lines.slice(0, i).findLast((prev) => prev.trimEnd().endsWith("{"))!
        return [rule.replace("{", "").replace("@utility ", ".").trim()]
      })
    })
    expect(cut.length).toBeGreaterThan(8)
    const brand = read("kilo-vscode/webview-ui/src/styles/brand.css")
    const held = (side: string) =>
      brand
        .split(`)::${side}`)[0]!
        .split(":is(")
        .at(-1)!
        .split(",")
        .map((name) => name.trim())
    for (const side of ["before", "after"]) expect(cut.filter((name) => !held(side).includes(name))).toEqual([])
    expect(brand).toContain('content: "\\200E"')
  })

  it("stops every pulsing placeholder when motion is reduced", () => {
    const css = read("kilo-vscode/webview-ui/agent-manager/agent-manager.css")
    const pulsing = [...css.matchAll(/^(\.[\w-]+) \{[^}]*am-skeleton-pulse/gm)].map((match) => match[1]!)
    expect(pulsing.length).toBe(6)
    const still = [...css.matchAll(/prefers-reduced-motion: reduce\) \{\n([\s\S]*?)\n\}/g)]
      .map((match) => match[1]!)
      .join("\n")
    expect(pulsing.filter((name) => !still.includes(name))).toEqual([])
  })

  it("says 1 version, not 1 versions, in every language", () => {
    const dir = "kilo-vscode/webview-ui/agent-manager/i18n"
    const files = readdirSync(join(packages, dir)).filter((file) =>
      read(join(dir, file)).includes('"agentManager.worktree.versions"'),
    )
    expect(files.length).toBeGreaterThan(20)
    for (const file of files) expect(read(join(dir, file))).toContain('"agentManager.worktree.version": "')
    expect(read(join(dir, "en.ts"))).toContain('"agentManager.worktree.version": "1 version",')
    expect(read("kilo-vscode/webview-ui/agent-manager/WorktreeItem.tsx")).toContain("props.groupSize === 1")
  })

  it("tells a provider without accounts from a filter that hides them", () => {
    const modal = read("kilo-vscode/webview-ui/agent-manager/ProvidersModal.tsx")
    expect(modal).toContain(
      '? "It runs on this PC, so it needs no account." : "No account yet. Add one above to use this provider."',
    )
    expect(modal).toMatch(/No accounts match this filter\. <button onClick=\{[^}]*setSearch\(""\); setFilter\("all"\)/)
  })

  it("leaves no empty band in a sub-agent's card, and no white text on a faded disabled button", () => {
    const overrides = read("kilo-vscode/webview-ui/src/styles/tool-overrides.css")
    expect(overrides).toMatch(/:has\(> \[data-component="task-tools"\]:empty\) \{\s*display: none;/)
    const rule = read("kilo-vscode/webview-ui/src/styles/brand.css")
      .split('[data-variant="primary"]:disabled {')[1]!
      .split("}")[0]!
    expect(rule).toContain("color: var(--text-base);")
    expect(rule).not.toContain("--surface-brand-base")
  })

  it("lets a model's Test and Add buttons grow with the agent's font size", () => {
    const css = read("kilo-vscode/webview-ui/agent-manager/providers-modal.css")
    const rules = css
      .split(/\r?\n/)
      .filter((line) => /article>div button\[aria-label\^="(Test |Add to Agent)"\]/.test(line))
    expect(rules.length).toBe(2)
    for (const rule of rules) expect(rule).toContain("height:auto;min-height:24px;")
  })

  it("gives the worktree row's badge and buttons their own room, instead of a fixed fade over the title", () => {
    const css = read("kilo-vscode/webview-ui/agent-manager/agent-manager.css")
    expect(css).not.toMatch(/\.am-worktree-item:hover \.am-worktree-branch[^}]*mask-image/)
    expect(css).toMatch(/\.am-worktree-item:hover \.am-wt-hover-actions,[^{]*\{\s*position: static;/)
  })

  it("starts a new worktree from the default branch when the folder itself has none", () => {
    const store = (base: string | undefined, branch: string) => ({
      defaultBaseBranch: () => base,
      localStats: () => ({ branch }),
    })
    expect(defaultBase(store(undefined, ""), true, "main")).toBe("main")
    expect(defaultBase(store(undefined, ""), false, "main")).toBeUndefined()
    expect(defaultBase(store(undefined, "topic"), true, "main")).toBe("topic")
    expect(defaultBase(store("dev", ""), true, "main")).toBe("dev")
  })

  it("lets a long error shrink beside its icon, so its end isn't cut off", () => {
    const css = read("kilo-ui/src/components/message-part.css")
    expect(css).toMatch(/> \[data-slot="message-part-tool-error-message"\] \{\s*flex: 1;/)
  })

  it("works the palette out where the light tokens are, so a light theme's buttons get light ink", () => {
    const tokens = read("kilo-vscode/webview-ui/src/styles/cannonbolt-tokens.css")
    expect(tokens).toMatch(/body\.vscode-light,\s*body\.vscode-high-contrast-light \{/)
    const css = ["kilo-vscode/webview-ui"].flatMap(styles).filter((text) => text !== tokens)
    // A root-only rule reads the dark tokens, whatever the theme. brand.css's --kilo-yellow is used by nobody.
    const rootOnly = css.flatMap((text) => [...text.matchAll(/(^|\n)(:root) \{([^}]*)\}/g)].map((match) => match[3]!))
    expect(rootOnly.filter((rule) => rule.includes("var(--cannonbolt-"))).toEqual([])
    expect(read("kilo-vscode/webview-ui/agent-manager/agent-manager.css")).toMatch(/:root,\nbody \{\n  --cb-steel/)
  })
})

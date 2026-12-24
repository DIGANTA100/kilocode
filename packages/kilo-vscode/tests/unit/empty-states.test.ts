// kilocode_change - new file (CannonBolt UX-010): empty and error states say why and what to do next
import { describe, expect, it } from "bun:test"
import { readFileSync, unlinkSync } from "node:fs"
import path from "node:path"
import { build } from "esbuild"
import { solidPlugin } from "esbuild-plugin-solid"
import { providerListView } from "../../webview-ui/agent-manager/provider-list-view"

const root = path.resolve(import.meta.dir, "../..")
const webview = path.join(root, "webview-ui")
const read = (file: string) => readFileSync(path.join(webview, file), "utf8")

async function runFixture(name: string) {
  const solid = path.dirname(Bun.resolveSync("solid-js/package.json", webview))
  const aliases: Record<string, string> = {
    "solid-js": path.join(solid, "dist/solid.js"),
    "solid-js/web": path.join(solid, "web/dist/web.js"),
    "solid-js/store": path.join(solid, "store/dist/store.js"),
  }
  const dedupe = {
    name: "solid-dedupe",
    setup(ctx: Parameters<NonNullable<Parameters<typeof build>[0]["plugins"]>[number]["setup"]>[0]) {
      ctx.onResolve({ filter: /^solid-js(\/web|\/store)?$/ }, (args) => ({ path: aliases[args.path] }))
    },
  }
  const result = await build({
    entryPoints: [path.join(root, `tests/fixtures/${name}.tsx`)],
    bundle: true,
    conditions: ["browser"],
    external: ["happy-dom"],
    format: "esm",
    logLevel: "silent",
    loader: { ".css": "empty", ".svg": "dataurl", ".png": "dataurl" },
    platform: "node",
    plugins: [dedupe, solidPlugin()],
    target: "es2022",
    write: false,
  })
  const file = path.join(root, `.${name}-${crypto.randomUUID()}.mjs`)
  await Bun.write(file, result.outputFiles.at(0)!.contents)
  try {
    const child = Bun.spawnSync(["bun", file], { cwd: webview, stdout: "pipe", stderr: "pipe" })
    return { code: child.exitCode, output: child.stdout.toString() + child.stderr.toString() }
  } finally {
    unlinkSync(file)
  }
}

describe("provider manager grid", () => {
  it("picks one view for every empty grid", () => {
    expect(providerListView({ total: 0, visible: 0, loaded: false, loadError: "" })).toBe("loading")
    expect(
      providerListView({ total: 0, visible: 0, loaded: false, loadError: "Gateway-Lite is not running yet." }),
    ).toBe("failed")
    expect(providerListView({ total: 0, visible: 0, loaded: true, loadError: "" })).toBe("none")
    expect(providerListView({ total: 3, visible: 0, loaded: true, loadError: "" })).toBe("no-match")
    expect(providerListView({ total: 3, visible: 2, loaded: true, loadError: "" })).toBe("list")
    // A list already shown stays when a later refresh fails.
    expect(
      providerListView({
        total: 3,
        visible: 3,
        loaded: true,
        loadError: "Gateway-Lite took too long to answer. Try again.",
      }),
    ).toBe("list")
  })

  it("says why it is empty: loading, failed (plainly, with Try again), no account yet, no match", async () => {
    const run = await runFixture("providers-empty-states")
    expect(run.code, run.output).toBe(0)
    expect(run.output).toContain("providers empty states ok")
  }, 30_000)
})

describe("Control Center empty and error states", () => {
  it("draw a picture for what is missing", () => {
    const art = read("agent-manager/control-center/empty-art.tsx")
    for (const kind of ["providers", "combos", "usage", "search", "error"])
      expect(art).toContain(`props.kind === "${kind}"`)
    const usage = read("agent-manager/control-center/UsagePanel.tsx")
    expect(usage).toContain('<EmptyState art="error" title="Usage could not be loaded"')
    expect(usage).toContain('<EmptyState art="usage" title="No requests in this range"')
    const combos = read("agent-manager/control-center/CombosPanel.tsx")
    expect(combos).toContain('<EmptyState art="error" title="Combos could not be loaded"')
    expect(combos).toContain('<EmptyArt kind="combos" />')
    // the empty provider list names the real command (cannonbolt.gateway.restart), where it lives
    expect(read("agent-manager/ProvidersModal.tsx")).toContain(
      "Run “CannonBolt: Restart Gateway-Lite” from the Command Palette, then try again.",
    )
  })

  it("colour the drawings from the theme, never a literal", () => {
    const css = read("agent-manager/control-center/control-center.css")
    const block = css.slice(css.indexOf(".am-cc-art {"), css.indexOf(".am-cc-empty-actions"))
    expect(block).toContain(".am-cc-art-accent")
    expect(block).not.toMatch(/#[0-9a-f]{3,8}\b|rgba?\(/i)
  })
})

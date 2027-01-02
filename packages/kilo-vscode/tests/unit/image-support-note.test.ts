// kilocode_change - new file (CannonBolt AG-026): images are sent only to models that take them, and the composer says so
import { describe, expect, it } from "bun:test"
import { readFileSync, unlinkSync } from "node:fs"
import path from "node:path"
import { build } from "esbuild"
import { solidPlugin } from "esbuild-plugin-solid"

const root = path.resolve(import.meta.dir, "../..")
const webview = path.join(root, "webview-ui")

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

describe("images in the composer", () => {
  it("names the chosen model when it isn't known to take images, and only then", async () => {
    const run = await runFixture("image-support-note")
    expect(run.code, run.output).toBe(0)
    expect(run.output).toContain("image support note ok")
  }, 30_000)

  it("shows the note under the attached images, for the session's own model", () => {
    const source = readFileSync(path.join(webview, "src/components/chat/PromptInput.tsx"), "utf8")
    const images = source.indexOf("<AttachmentList")
    const note = source.indexOf("<ImageSupportNote")
    const input = source.indexOf('<div class="prompt-input-wrapper">')
    expect(images).toBeGreaterThan(0)
    expect(note).toBeGreaterThan(images)
    expect(input).toBeGreaterThan(note)
    const jsx = source.slice(note, source.indexOf("/>", note))
    expect(jsx).toContain("images={imageAttach.images().filter((file) => isImage(file.mime)).length}")
    expect(jsx).toContain("model={provider.findModel(session.selected(sid()))}")
  })
})

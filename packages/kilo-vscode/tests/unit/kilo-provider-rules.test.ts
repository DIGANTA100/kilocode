// kilocode_change - new file (CannonBolt AG-013): the rule files the agent loads, listed in the settings.
import { describe, expect, it, spyOn } from "bun:test"
import type { KiloClient } from "@kilocode/sdk/v2/client"
import * as vscode from "vscode"
import { KiloProviderRules } from "../../src/kilo-provider/rules"

const LOADED = [
  { path: "/repo/AGENTS.md", scope: "project" as const },
  { path: "/repo/.cannonbolt/rules/style.md", scope: "project" as const },
  { path: "/home/me/.config/kilo/AGENTS.md", scope: "global" as const },
]

// dir null: no project.
function subject(client: KiloClient | undefined, dir: string | null = "/repo") {
  const posts: Array<Record<string, unknown>> = []
  const rules = new KiloProviderRules({
    client: () => client,
    dir: () => dir ?? undefined,
    post: (message) => posts.push(message as Record<string, unknown>),
  })
  return { rules, posts }
}

function client(loaded = LOADED, asked?: unknown[]) {
  return {
    config: {
      rules: async (params: unknown) => {
        asked?.push(params)
        return { data: { scope: "project", target: "/repo/AGENTS.md", files: [], loaded } }
      },
    },
  } as unknown as KiloClient
}

describe("KiloProviderRules", () => {
  it("sends the files the agent loads for the project", async () => {
    const asked: unknown[] = []
    const { rules, posts } = subject(client(LOADED, asked))
    expect(await rules.handle({ type: "requestRules" })).toBe(true)
    expect(asked).toEqual([{ directory: "/repo" }])
    expect(posts).toEqual([{ type: "rulesLoaded", loaded: LOADED }])
  })

  it("sends an empty list, and why, when there is no engine or no project", async () => {
    const none = subject(undefined)
    await none.rules.handle({ type: "requestRules" })
    expect(none.posts).toEqual([{ type: "rulesLoaded", loaded: [] }])

    const noProject = subject(client(), null)
    await noProject.rules.handle({ type: "requestRules" })
    expect(noProject.posts).toEqual([{ type: "rulesLoaded", loaded: [] }])

    const failing = subject({
      config: {
        rules: async () => {
          throw new Error("engine down")
        },
      },
    } as unknown as KiloClient)
    await failing.rules.handle({ type: "requestRules" })
    expect(failing.posts).toEqual([{ type: "rulesLoaded", loaded: [], error: "engine down" }])
  })

  it("opens a loaded rule file in an editor, to edit", async () => {
    const opened = spyOn(vscode.workspace, "openTextDocument")
    const shown = spyOn(vscode.window, "showTextDocument")
    opened.mockClear()
    shown.mockClear()
    const { rules } = subject(client())
    await rules.handle({ type: "requestRules" })
    expect(await rules.handle({ type: "openRuleFile", path: "/repo/.cannonbolt/rules/style.md" })).toBe(true)
    expect(opened).toHaveBeenCalledTimes(1)
    expect((opened.mock.calls[0]?.[0] as vscode.Uri).fsPath).toBe(
      vscode.Uri.file("/repo/.cannonbolt/rules/style.md").fsPath,
    )
    expect(shown).toHaveBeenCalledTimes(1)
    expect(shown.mock.calls[0]?.[1]).toEqual({ preview: false })
  })

  it("opens nothing the engine did not report, whatever the webview asks", async () => {
    const opened = spyOn(vscode.workspace, "openTextDocument")
    opened.mockClear()
    const { rules } = subject(client())
    // Before any list was fetched, and for a path outside the list.
    await rules.handle({ type: "openRuleFile", path: "/repo/AGENTS.md" })
    await rules.handle({ type: "requestRules" })
    await rules.handle({ type: "openRuleFile", path: "/etc/passwd" })
    await rules.handle({ type: "openRuleFile", path: 42 })
    expect(opened).not.toHaveBeenCalled()
  })

  it("leaves other messages to other handlers", async () => {
    const { rules } = subject(client())
    expect(await rules.handle({ type: "requestMemory" })).toBe(false)
  })
})

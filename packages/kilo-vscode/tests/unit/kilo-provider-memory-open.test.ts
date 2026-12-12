// kilocode_change - new file (CannonBolt AG-013): open a project memory file from the settings, to edit it.
import { describe, expect, it, spyOn } from "bun:test"
import type { KiloClient } from "@kilocode/sdk/v2/client"
import * as vscode from "vscode"
import { KiloProviderMemory } from "../../src/kilo-provider/memory"

function subject(client: KiloClient | undefined) {
  const memory = new KiloProviderMemory({
    client: () => client,
    session: () => undefined,
    dir: () => "/repo",
    post: () => {},
  })
  return memory
}

function client(enabled: boolean) {
  return {
    memory: {
      status: async () => ({ data: { root: "/data/memory/repo", state: { enabled }, index: { estimatedTokens: 0 } } }),
    },
  } as unknown as KiloClient
}

describe("opening a memory file", () => {
  it("opens the named memory file from the project's memory folder, in an editor", async () => {
    const opened = spyOn(vscode.workspace, "openTextDocument")
    const shown = spyOn(vscode.window, "showTextDocument")
    opened.mockClear()
    shown.mockClear()
    const memory = subject(client(true))
    expect(await memory.handle({ type: "openMemoryFile", file: "corrections.md" })).toBe(true)
    expect((opened.mock.calls[0]?.[0] as vscode.Uri).fsPath).toBe("/data/memory/repo/corrections.md")
    expect(shown.mock.calls[0]?.[1]).toEqual({ preview: false })
  })

  it("opens only the three memory files, never another path", async () => {
    const opened = spyOn(vscode.workspace, "openTextDocument")
    opened.mockClear()
    const memory = subject(client(true))
    for (const file of ["../../secrets.txt", "state.json", "/etc/passwd", 7]) {
      expect(await memory.handle({ type: "openMemoryFile", file })).toBe(true)
    }
    expect(opened).not.toHaveBeenCalled()
  })

  it("says why when memory is off or the engine is not there", async () => {
    const opened = spyOn(vscode.workspace, "openTextDocument")
    const warn = spyOn(vscode.window, "showWarningMessage")
    opened.mockClear()
    warn.mockClear()
    await subject(client(false)).handle({ type: "openMemoryFile", file: "project.md" })
    await subject(undefined).handle({ type: "openMemoryFile", file: "project.md" })
    expect(opened).not.toHaveBeenCalled()
    expect(warn).toHaveBeenCalledTimes(2)
  })
})

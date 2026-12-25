// kilocode_change - new file (CannonBolt AG-028): searching past sessions, and exporting one without its secrets.
import { afterEach, describe, expect, it } from "bun:test"
import * as vscode from "vscode"
import { redactSecrets, removedNote } from "../../src/cannonbolt/redact-secrets"
import { handleSessionContentSearch } from "../../src/cannonbolt/session-content-search"
import { sessionDirs, sessionToWebview } from "../../src/kilo-provider-utils"
import { routeEarlyMessage } from "../../src/kilo-provider/early-message"
import { exportTranscript } from "../../src/kilo-provider/export-transcript"
import { markWords } from "../../webview-ui/src/components/history/content-search"
import { fixture } from "../fixtures/run"

const session = { id: "ses_12345678", title: "Login page", time: { created: 1_000, updated: 2_000 } }

describe("searching past sessions", () => {
  const search = async (answer: () => Promise<unknown>, signal?: AbortSignal) => {
    const calls: unknown[] = []
    const posted: Array<Record<string, any>> = []
    const client = {
      sessionSearch: {
        search: (input: unknown) => {
          calls.push(input)
          return answer()
        },
      },
    }
    await handleSessionContentSearch({
      client: client as never,
      message: { requestId: "r1", query: "flux" },
      dirs: ["/repo", "/repo/wt"],
      signal,
      session: sessionToWebview,
      post: (message) => posted.push(message as Record<string, any>),
    })
    return { calls, posted }
  }

  it("asks for the folders History lists, and adds a found session to the list before naming it", async () => {
    const results = [
      { session, matches: [{ source: "user", text: "the flux" }] },
      { session: { ...session, id: "b" }, matches: [] },
    ]
    const { calls, posted } = await search(async () => ({ data: { results } }))
    expect(calls).toEqual([{ directory: "/repo", query: "flux", directories: ["/repo", "/repo/wt"] }])
    expect(posted.map((message) => message.type)).toEqual([
      "sessionUpdated",
      "sessionUpdated",
      "sessionContentSearchResult",
    ])
    expect(posted[0]!.session).toMatchObject({ id: "ses_12345678", title: "Login page" })
    expect(posted[2]).toEqual({
      type: "sessionContentSearchResult",
      requestId: "r1",
      results: [
        { id: "ses_12345678", text: "the flux" },
        { id: "b", text: "" },
      ],
    })
  })

  it("answers with nothing when the search fails, and stays silent when a newer one replaced it", async () => {
    const failed = await search(() => Promise.reject(new Error("offline")))
    expect(failed.posted).toEqual([{ type: "sessionContentSearchResult", requestId: "r1", results: [] }])
    const abort = new AbortController()
    abort.abort()
    expect((await search(async () => ({ data: { results: [] } }), abort.signal)).posted).toEqual([])
  })

  it("reaches the provider from the webview, and an incomplete message does not", async () => {
    const calls: string[][] = []
    const ctx = { searchSessions: async (...args: string[]) => void calls.push(args) }
    const message = { type: "requestSessionContentSearch", requestId: "r1", query: "flux" }
    expect(await routeEarlyMessage(message, ctx as never)).toBe(true)
    expect(await routeEarlyMessage({ ...message, query: 5 } as never, ctx as never)).toBe(true)
    expect(calls).toEqual([["r1", "flux"]])
  })

  it("uses the same folders as the list", () => {
    const input = { workspaceDirectory: "/repo", sessionDirectories: new Map([["s", "/other"]]) }
    expect(sessionDirs({ ...input, worktreeDirectories: () => ["/repo", "/repo/wt"] })).toEqual(["/repo", "/repo/wt"])
    expect(sessionDirs(input)).toEqual(["/repo", "/other"])
  })

  it("marks the searched words, whatever characters they have", () => {
    expect(markWords("Call a.b(c) and A.B", "a.b")).toEqual([
      { text: "Call ", hit: false },
      { text: "a.b", hit: true },
      { text: "(c) and ", hit: false },
      { text: "A.B", hit: true },
    ])
    expect(markWords("axb", "a.b")).toEqual([{ text: "axb", hit: false }])
    expect(markWords("  ", "a")).toEqual([])
  })

  it("shows the sessions and the line in History", () => fixture("history-search"), 30_000)
})

describe("exporting a session", () => {
  const window = vscode.window as unknown as Record<string, unknown>
  const workspace = vscode.workspace as unknown as Record<string, any>
  const saved = { dialog: window.showSaveDialog, fs: workspace.fs }
  afterEach(() => {
    window.showSaveDialog = saved.dialog
    workspace.fs = saved.fs
  })

  const run = async (answer: unknown) => {
    const written: string[] = []
    const requests: any[] = []
    let asked = 0
    window.showSaveDialog = async () => {
      asked++
      return vscode.Uri.file("/tmp/session.md")
    }
    const writeFile = async (_: unknown, data: Uint8Array) => void written.push(Buffer.from(data).toString())
    workspace.fs = { ...saved.fs, writeFile }
    const client = {
      session: {
        get: async () => ({ data: session }),
        messages: async () => ({
          data: [{ info: { id: "m1", role: "user" }, parts: [{ type: "text", text: "my key" }] }],
          response: { headers: new Headers() },
        }),
      },
    }
    const command = (async (name: string, message: unknown) => {
      requests.push([name, message])
      if (answer instanceof Error) throw answer
      return answer
    }) as never
    const input = { sessionID: session.id, dir: "/repo", run: command }
    const result = await exportTranscript(client as never, input).catch((error: Error) => error)
    return { result, written, requests, asked }
  }

  it("writes what Gateway-Lite gives back, and says what was removed", async () => {
    const removed = [
      { kind: "GitHub token", count: 2 },
      { kind: "password", count: 1 },
    ]
    const out = await run({ ok: true, data: { text: "clean", removed } })
    expect(out.requests[0][0]).toBe("cannonbolt.providers.request")
    expect(out.requests[0][1]).toMatchObject({ type: "gateway.request", action: "privacy.redact" })
    expect(out.requests[0][1].payload.text).toContain("# Login page")
    expect(out.requests[0][1].payload.text).toContain("my key")
    expect(out.written).toEqual(["clean"])
    expect(out.result).toBe("3 secrets were removed: 2 GitHub token, 1 password.")
  })

  it("writes nothing when the text could not be checked", async () => {
    const answers = [new Error("no such command"), undefined, { ok: false, error: "timeout" }, { ok: true, data: {} }]
    for (const answer of answers) {
      const out = await run(answer)
      expect(out.written).toEqual([])
      expect(out.asked).toBe(0)
      expect(String(out.result)).toContain("The session was not exported")
      expect(String(out.result)).not.toContain("timeout")
    }
  })

  it("says nothing about secrets when there were none", async () => {
    expect(removedNote([])).toBe("")
    expect(removedNote([{ kind: "password", count: 1 }])).toBe("1 secret was removed: 1 password.")
    const answer = (async () => ({ ok: true, data: { text: "same" } })) as never
    expect(await redactSecrets(answer, "same")).toEqual({ text: "same", removed: [] })
  })
})

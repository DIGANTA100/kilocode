import { describe, expect, it, mock } from "bun:test"

const { AgentManagerProvider } = await import("../../src/agent-manager/AgentManagerProvider")
const { reportClosed } = await import("../../src/agent-manager/provider-lifecycle") // kilocode_change - CannonBolt AG-021

type Manager = {
  projectScope: { current: () => unknown; run: (ctx: unknown, fn: () => unknown) => unknown }
  contexts: { active: () => unknown }
  connectionService: { getClient: () => unknown }
  panel: {
    postMessage: (message: unknown) => void
    sessions: {
      getSessionDirectories: () => ReadonlyMap<string, string>
      clearSessionDirectory: (id: string) => void
      abortSessions: (ids: readonly string[]) => Promise<void>
    }
  }
  panelSessions: Set<string>
  getStateManager: () => unknown
  getRoot: () => string
  pushState: () => void
  log: (...args: unknown[]) => void
  onCloseSession: (sessionId: string) => Promise<null>
}

function createManager(options?: { dir?: string; panelDir?: string; state?: boolean }) {
  const stopped: unknown[] = []
  const aborted: string[][] = []
  const cleared: string[] = []
  const removed: string[] = []
  const messages: unknown[] = []
  const events: string[] = []
  const client = {
    backgroundProcess: {
      stopSession: mock(async (params: unknown) => {
        stopped.push(params)
        events.push("processes")
        return { data: {} }
      }),
    },
  }
  const state = {
    directoryFor: mock((sessionId: string) => (sessionId === "s1" ? options?.dir : undefined)),
    removeSession: mock((sessionId: string) => {
      removed.push(sessionId)
      events.push("remove")
    }),
  }
  const manager = Object.create(AgentManagerProvider.prototype) as Manager
  manager.connectionService = { getClient: () => client }
  manager.panel = {
    postMessage: (message) => messages.push(message),
    sessions: {
      getSessionDirectories: () => new Map(options?.panelDir ? [["s1", options.panelDir]] : []),
      clearSessionDirectory: (id) => cleared.push(id),
      abortSessions: async (ids) => {
        aborted.push([...ids])
        events.push("abort")
      },
    },
  }
  manager.panelSessions = new Set(["s1"])
  manager.getStateManager = () => (options?.state === false ? undefined : state)
  manager.getRoot = () => "/repo"
  manager.pushState = mock(() => undefined)
  manager.log = mock(() => undefined)
  const ctx = {
    peekState: () => (options?.state === false ? undefined : state),
    root: "/repo",
    stale: new Set<string>(),
    worktreeManager: () => ({}),
  }
  manager.projectScope = { current: () => ctx, run: (_: unknown, fn: () => unknown) => fn() }
  manager.contexts = { active: () => ctx }

  return { manager, stopped, aborted, cleared, removed, messages, events }
}

describe("AgentManagerProvider closeSession", () => {
  // The session leaves Agent Manager state before its processes are stopped:
  // process shutdown can be slow, and a state push that still listed the closed
  // session would restore the tab the user just closed.
  it("aborts the agent, drops the tab, then stops its processes", async () => {
    const { manager, stopped, aborted, cleared, removed, messages, events } = createManager({ dir: "/repo/worktree" })

    await manager.onCloseSession("s1")

    expect(aborted).toEqual([["s1"]])
    expect(stopped).toEqual([{ sessionID: "s1", directory: "/repo/worktree" }])
    expect(events).toEqual(["abort", "remove", "processes"])
    expect(removed).toEqual(["s1"])
    expect(cleared).toEqual(["s1"])
    expect(messages).toEqual([])
    expect(manager.panelSessions.has("s1")).toBe(false)
  })

  it("falls back to session provider directory mappings", async () => {
    const { manager, stopped } = createManager({ panelDir: "/repo/panel-worktree" })

    await manager.onCloseSession("s1")

    expect(stopped).toEqual([{ sessionID: "s1", directory: "/repo/panel-worktree" }])
  })

  it("still aborts when Agent Manager has no workspace state", async () => {
    const { manager, aborted, removed } = createManager({ state: false })

    await manager.onCloseSession("s1")

    expect(aborted).toEqual([["s1"]])
    expect(removed).toEqual([])
  })
})

// kilocode_change start - CannonBolt AG-021
describe("closing the Agent Manager", () => {
  const report = async (count: number, answer?: string) => {
    const shown: unknown[] = []
    const open = mock(() => undefined)
    const choose = async (kind: string, message: string, actions: readonly string[]) => {
      shown.push([kind, message, [...actions]])
      return answer
    }
    await reportClosed(Promise.resolve(count), { choose }, open)
    return { shown, opened: open.mock.calls.length }
  }

  it("says how many agents it stopped", async () => {
    const message = (what: string) => `Closing the Agent Manager stopped ${what}. Open it again to continue.`
    const actions = ["Open Agent Manager"]
    expect((await report(1)).shown).toEqual([["info", message("1 running agent"), actions]])
    expect((await report(3)).shown).toEqual([["info", message("3 running agents"), actions]])
  })

  it("stays quiet when nothing was running", async () => {
    expect((await report(0)).shown).toEqual([])
  })

  it("opens the Agent Manager again only when asked", async () => {
    expect((await report(2, "Open Agent Manager")).opened).toBe(1)
    expect((await report(2)).opened).toBe(0)
  })
})
// kilocode_change end

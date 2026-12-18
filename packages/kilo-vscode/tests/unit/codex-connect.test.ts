// kilocode_change - new file (CannonBolt PV-033): Add account on OpenAI Codex starts a sign-in only from Browser login
import { describe, expect, it } from "bun:test"
import { CodexConnect, type CodexSession } from "../../webview-ui/agent-manager/codex-connect"

const session = (id: string): CodexSession => ({
  sessionId: id,
  authorizationUrl: `https://auth.example.test/${id}`,
  expiresIn: 600,
  redirectUri: "http://localhost:1455/auth/callback",
})

function harness() {
  const log: string[] = []
  let answer: (value: CodexSession | undefined) => void = () => {}
  const shown: Array<{ session?: string; waiting: boolean }> = []
  const flow = new CodexConnect({
    start: () => {
      log.push("start")
      return new Promise((resolve) => (answer = resolve))
    },
    cancel: (id) => log.push(`cancel ${id}`),
    show: (value, waiting) => shown.push({ session: value?.sessionId, waiting }),
  })
  return { flow, log, shown, answer: (value: CodexSession | undefined) => answer(value) }
}

describe("Connect OpenAI Codex", () => {
  it("opens on a choice: nothing starts, nothing waits", () => {
    const { flow, log, shown } = harness()
    flow.open()
    expect(log).toEqual([])
    expect(shown.at(-1)).toEqual({ session: undefined, waiting: false })
    expect(flow.active).toBe(false)
  })

  it("Browser login starts one session and shows it", async () => {
    const { flow, log, shown, answer } = harness()
    flow.open()
    const signing = flow.signIn()
    expect(shown.at(-1)).toEqual({ session: undefined, waiting: true })
    void flow.signIn() // a second click while it starts starts nothing more
    answer(session("s1"))
    await signing
    expect(log).toEqual(["start"])
    expect(shown.at(-1)).toEqual({ session: "s1", waiting: true })
    await flow.signIn() // nor once it has started
    expect(log).toEqual(["start"])
  })

  it("Import, Cancel or closing ends a started session", async () => {
    const { flow, log, shown, answer } = harness()
    const signing = flow.signIn()
    answer(session("s1"))
    await signing
    flow.end()
    expect(log).toEqual(["start", "cancel s1"])
    expect(shown.at(-1)).toEqual({ session: undefined, waiting: false })
    flow.end() // ending again cancels nothing more
    expect(log).toEqual(["start", "cancel s1"])
    expect(flow.active).toBe(false)
  })

  it("a session whose start answers after Cancel is ended at once and never shown", async () => {
    const { flow, log, shown, answer } = harness()
    const signing = flow.signIn()
    flow.end()
    answer(session("late"))
    await signing
    expect(log).toEqual(["start", "cancel late"])
    expect(shown.at(-1)).toEqual({ session: undefined, waiting: false })
    expect(flow.active).toBe(false)
  })

  it("Browser login chosen again before a cancelled start answers keeps that session", async () => {
    const { flow, log, shown, answer } = harness()
    const signing = flow.signIn()
    flow.end()
    void flow.signIn()
    answer(session("s1"))
    await signing
    expect(log).toEqual(["start"])
    expect(shown.at(-1)).toEqual({ session: "s1", waiting: true })
  })

  it("a saved account's session is not cancelled again; reopening starts nothing", async () => {
    const { flow, log, answer } = harness()
    const signing = flow.signIn()
    answer(session("s1"))
    await signing
    flow.done()
    flow.open()
    flow.end()
    expect(log).toEqual(["start"])
  })

  it("a start that fails leaves the choice, and Browser login can be tried again", async () => {
    const { flow, log, shown, answer } = harness()
    const first = flow.signIn()
    answer(undefined)
    await first
    expect(shown.at(-1)).toEqual({ session: undefined, waiting: false })
    expect(flow.active).toBe(false)
    const second = flow.signIn()
    answer(session("s2"))
    await second
    expect(log).toEqual(["start", "start"])
    expect(shown.at(-1)).toEqual({ session: "s2", waiting: true })
  })
})

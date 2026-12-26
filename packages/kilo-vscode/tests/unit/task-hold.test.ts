// kilocode_change - new file (CannonBolt ED-024)
import { describe, expect, it } from "bun:test"
import { readFileSync } from "node:fs"
import { join } from "node:path"
import { createTaskHold } from "../../webview-ui/src/utils/task-hold"

function setup(wait = 1_000) {
  const state = { ready: false, sends: true, sent: [] as string[], box: "" }
  const hold = createTaskHold<string>({
    ready: () => state.ready,
    send: (task) => {
      if (state.sends) state.sent.push(task)
      return state.sends
    },
    show: (task) => void (state.box += task),
    shown: (task) => state.box === task,
    clear: () => void (state.box = ""),
    wait,
  })
  return { state, hold }
}

describe("createTaskHold", () => {
  it("sends at once when the chat is ready", () => {
    const { state, hold } = setup()
    state.ready = true
    hold.add("explain")
    hold.flush()
    expect(state).toMatchObject({ sent: ["explain"], box: "" })
  })

  it("shows the message while the chat starts, then sends it once and empties the box", () => {
    const { state, hold } = setup()
    hold.add("explain")
    hold.flush()
    expect(state).toMatchObject({ sent: [], box: "explain" })
    state.ready = true
    hold.flush()
    hold.flush()
    expect(state).toMatchObject({ sent: ["explain"], box: "" })
  })

  it("leaves a message the user changed or removed to the user", () => {
    for (const box of ["explain, in Bangla", ""]) {
      const { state, hold } = setup()
      hold.add("explain")
      state.box = box
      state.ready = true
      hold.flush()
      expect(state).toMatchObject({ sent: [], box })
    }
  })

  it("doesn't send a draft that was already in the box, or a second message on top of it", () => {
    const { state, hold } = setup()
    state.box = "my draft. "
    hold.add("explain")
    state.ready = true
    hold.flush()
    expect(state).toMatchObject({ sent: [], box: "my draft. explain" })
  })

  it("keeps a message that can't be sent in the box", () => {
    const { state, hold } = setup()
    state.sends = false
    hold.add("explain")
    state.ready = true
    hold.flush()
    expect(state).toMatchObject({ sent: [], box: "explain" })
    state.box = ""
    hold.add("fix")
    expect(state).toMatchObject({ sent: [], box: "fix" })
  })

  it("doesn't send by itself long after the user asked", async () => {
    const { state, hold } = setup(5)
    hold.add("explain")
    await Bun.sleep(20)
    state.ready = true
    hold.flush()
    expect(state).toMatchObject({ sent: [], box: "explain" })
  })

  it("is what the composer uses for messages from editor actions", () => {
    const path = join(__dirname, "..", "..", "webview-ui", "src", "components", "chat", "PromptInput.tsx")
    const src = readFileSync(path, "utf8")
    expect(src).toContain('if (message.type === "triggerTask") tasks.add(message)')
  })
})

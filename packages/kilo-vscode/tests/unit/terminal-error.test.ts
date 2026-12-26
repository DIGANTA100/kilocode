// kilocode_change - new file (CannonBolt ED-024): a failed terminal command, explained by the agent on request
import { afterEach, beforeEach, describe, expect, it } from "bun:test"
import * as vscode from "vscode"
import pkg from "../../package.json"
import { registerTerminalActions } from "../../src/services/code-actions/register-terminal-actions"

type Handler = (event: unknown) => unknown
type Dialog = { title: string; detail?: string; modal?: boolean; actions: string[] }

const COMMAND = "cannonbolt.agent.terminalExplainError"
const KEY = "cannonbolt.agent.terminalFailed"
const api = vscode as unknown as { window: Record<string, unknown>; commands: Record<string, unknown> }
const saved = { window: { ...api.window }, commands: { ...api.commands } }

function output(...chunks: string[]) {
  return async function* () {
    for (const chunk of chunks) yield chunk
  }
}

function execution(command: string, read: () => AsyncIterable<string> = output(), cwd?: string) {
  return { commandLine: { value: command }, cwd: cwd ? { fsPath: cwd } : undefined, read }
}

function setup(agent = false) {
  const handlers = new Map<string, Handler>()
  const commands = new Map<string, () => Promise<void>>()
  const context = new Map<string, unknown>()
  const dialogs: Dialog[] = []
  const posts: Array<Record<string, unknown>> = []
  const order: string[] = []
  const answer = { value: undefined as string | undefined }
  const bar = { text: "", tooltip: "", visible: false, show: () => {}, hide: () => {}, dispose: () => {} }
  bar.show = () => void (bar.visible = true)
  bar.hide = () => void (bar.visible = false)

  const listen = (name: string) => (handler: Handler) => {
    handlers.set(name, handler)
    return { dispose: () => undefined }
  }
  Object.assign(api.window, {
    activeTerminal: undefined,
    createStatusBarItem: () => bar,
    onDidStartTerminalShellExecution: listen("start"),
    onDidEndTerminalShellExecution: listen("end"),
    onDidChangeActiveTerminal: listen("active"),
    showInformationMessage: async (
      title: string,
      opts?: { modal?: boolean; detail?: string },
      ...actions: string[]
    ) => {
      dialogs.push({ title, detail: opts?.detail, modal: opts?.modal, actions })
      order.push("ask")
      return answer.value
    },
  })
  Object.assign(api.commands, {
    registerCommand: (id: string, run: () => Promise<void>) => {
      commands.set(id, run)
      return { dispose: () => undefined }
    },
    executeCommand: async (id: string, ...args: unknown[]) => {
      if (id === "setContext") context.set(args[0] as string, args[1])
      else order.push(id)
    },
  })
  const post = (message: Record<string, unknown>) => {
    order.push("post")
    posts.push(message)
  }
  registerTerminalActions(
    { subscriptions: [] } as never,
    { postMessage: post, waitForReady: async () => void order.push("ready") } as never,
    { postMessage: post, isActive: () => agent } as never,
  )

  const focus = (terminal: unknown) => {
    api.window.activeTerminal = terminal
    handlers.get("active")?.(terminal)
  }
  const run = async (terminal: unknown, item: ReturnType<typeof execution>, exitCode: number | undefined) => {
    handlers.get("start")?.({ terminal, execution: item })
    handlers.get("end")?.({ terminal, execution: item, exitCode })
    await Bun.sleep(5)
  }
  const click = () => commands.get(COMMAND)?.()
  return { handlers, context, dialogs, posts, order, answer, bar, focus, run, click }
}

beforeEach(() => void (api.window.activeTerminal = undefined))
afterEach(() => {
  Object.assign(api.window, saved.window)
  Object.assign(api.commands, saved.commands)
})

describe("a failed terminal command", () => {
  it("shows the button for the terminal it failed in, until another command runs there", async () => {
    const state = setup()
    const first = {}
    const second = {}
    state.focus(first)

    await state.run(first, execution("npm test"), 1)
    expect(state.context.get(KEY)).toBe(true)
    expect(state.bar).toMatchObject({ visible: true, text: "$(error) Explain error" })
    expect(state.bar.tooltip).toContain("npm test failed (exit code 1)")

    state.focus(second)
    expect(state.context.get(KEY)).toBe(false)
    expect(state.bar.visible).toBe(false)
    state.focus(first)
    expect(state.context.get(KEY)).toBe(true)

    await state.run(first, execution("npm test"), 0)
    expect(state.context.get(KEY)).toBe(false)
    expect(state.bar.visible).toBe(false)
  })

  it("isn't one the user stopped with Ctrl+C, one with no exit code, or one that worked", async () => {
    const state = setup()
    const terminal = {}
    state.focus(terminal)
    for (const code of [0, undefined, 130, -1073741510, 3221225786]) {
      await state.run(terminal, execution("npm run dev"), code)
      expect([code, state.context.get(KEY)]).toEqual([code, false])
    }
  })

  it("isn't one stopped with Ctrl+C in PowerShell, which reports 1 for it", async () => {
    const state = setup()
    const terminal = {}
    state.focus(terminal)
    const endings = ["10 packets\r\nControl-C\r\n", "ready\r\n^C", "ready\r\nTerminate batch job (Y/N)? y\r\n"]
    for (const ending of endings) {
      await state.run(terminal, execution("npm run dev", output(ending)), 1)
      expect([ending, state.context.get(KEY)]).toEqual([ending, false])
    }
    await state.run(terminal, execution("npm run dev", output("^C is not bound\r\nport in use\r\n")), 1)
    expect(state.context.get(KEY)).toBe(true)
  })

  it("ignores a failure that is reported after the next command started", async () => {
    const state = setup()
    const terminal = {}
    state.focus(terminal)
    const late = execution("slow", async function* () {
      await Bun.sleep(20)
      yield "boom"
    })
    state.handlers.get("start")?.({ terminal, execution: late })
    state.handlers.get("end")?.({ terminal, execution: late, exitCode: 1 })
    state.handlers.get("start")?.({ terminal, execution: execution("next") })
    await Bun.sleep(40)
    expect(state.context.get(KEY)).toBe(false)
  })

  it("sends nothing until the user agrees to what the dialog shows", async () => {
    const state = setup()
    const terminal = {}
    state.focus(terminal)
    const raw = output("\u001b[31mError: Cannot find module 'x'\u001b[0m\r\n", "    at main.js:3\r\n")
    await state.run(terminal, execution("node main.js", raw, "C:\\shop"), 1)

    await state.click()
    expect(state.posts).toEqual([])
    expect(state.order).toEqual(["ask"])
    const dialog = state.dialogs[0]!
    expect(dialog).toMatchObject({ modal: true, actions: ["Explain", "Edit First"] })
    for (const part of [
      "node main.js",
      "exit code 1",
      "C:\\shop",
      "2 lines",
      "Error: Cannot find module 'x'\n    at main.js:3",
    ])
      expect(dialog.detail).toContain(part)

    state.answer.value = "Explain"
    await state.click()
    expect(state.order.slice(1)).toEqual(["ask", "cannonbolt-agent.SidebarProvider.focus", "ready", "post"])
    expect(state.posts).toHaveLength(1)
    expect(state.posts[0]).toMatchObject({ type: "triggerTask" })
    expect(state.posts[0]!.text).toBe(
      [
        "This command failed in my terminal in C:\\shop:",
        "```\nnode main.js\n```",
        "",
        "Exit code: 1",
        "",
        "Output:",
        "```\nError: Cannot find module 'x'\n    at main.js:3\n```",
        "",
        "Explain in plain words what went wrong, then propose a fix. Look at the project's files if you need to. Don't change files or run the fix until I agree.",
      ].join("\n"),
    )
  })

  it("puts the whole message in the chat box, unsent, to edit first", async () => {
    const state = setup(true)
    const terminal = {}
    state.focus(terminal)
    await state.run(terminal, execution("make"), 2)
    state.answer.value = "Edit First"
    await state.click()
    expect(state.posts.map((post) => post.type)).toEqual(["appendChatBoxMessage", "action"])
    expect(state.posts[0]!.text).toContain("(no output)")
    // The Agent Manager is in use, so the sidebar stays as it is.
    expect(state.order).toEqual(["ask", "post", "post"])
    expect(state.dialogs[0]!.detail).toContain("printed nothing")
  })

  it("keeps the end of a long output, and output can't close its own code block", async () => {
    const state = setup()
    const terminal = {}
    state.focus(terminal)
    const lines = Array.from({ length: 30_000 }, (_, index) => `line ${index}\r\n`)
    await state.run(terminal, execution("build", output(...lines, "````\r\nthe real error\r\n")), 1)
    await Bun.sleep(100)
    state.answer.value = "Explain"
    await state.click()
    const text = String(state.posts[0]!.text)
    expect(text).toContain("the real error\n`````\n")
    expect(text).toContain("lines omitted")
    expect(text.split("\n").length).toBeLessThan(225)
    expect(state.dialogs[0]!.detail!.length).toBeLessThan(3_500)
  })

  it("says so when there is nothing to explain", async () => {
    const state = setup()
    state.focus({})
    await state.click()
    expect(state.dialogs.map((dialog) => [dialog.modal, dialog.actions])).toEqual([[undefined, []]])
    expect(state.posts).toEqual([])
  })

  it("has a button in the terminal panel's title bar only while a command has failed", () => {
    const menus = pkg.contributes.menus as Record<string, Array<{ command?: string; when?: string }>>
    expect(menus["view/title"]!.find((item) => item.command === COMMAND)?.when).toBe(`view == terminal && ${KEY}`)
    expect(menus["commandPalette"]!.find((item) => item.command === COMMAND)?.when).toBe(KEY)
  })
})

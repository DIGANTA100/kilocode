// kilocode_change - new file (CannonBolt AG-016): inline edit (Ctrl+I) and quick ask.
import { afterEach, beforeEach, describe, expect, it } from "bun:test"
import * as fs from "node:fs"
import * as path from "node:path"
import * as vscode from "vscode"
import {
  fromIndentation,
  moveRange,
  parseRequest,
  promptText,
  sliceContext,
  withLineBreaks,
} from "../../src/cannonbolt/inline-edit-core"
import {
  ACCEPT_COMMAND,
  INLINE_EDIT_COMMAND,
  PENDING_CONTEXT,
  REJECT_COMMAND,
  registerInlineEdit,
} from "../../src/cannonbolt/inline-edit"

describe("inline edit: what the user typed", () => {
  it("is a change, or a question when it starts with ?", () => {
    expect(parseRequest("  add a guard ")).toEqual({ mode: "edit", instruction: "add a guard" })
    expect(parseRequest("? what does this return")).toEqual({ mode: "ask", instruction: "what does this return" })
    expect(parseRequest("?")).toBeUndefined()
    expect(parseRequest("   ")).toBeUndefined()
    expect(parseRequest(undefined)).toBeUndefined()
  })

  it("writes a reply with the document's line breaks", () => {
    expect(withLineBreaks("a\nb\r\nc", "\r\n")).toBe("a\r\nb\r\nc")
    expect(withLineBreaks("a\r\nb\nc", "\n")).toBe("a\nb\nc")
  })

  it("sends a selection that starts in its line's indentation from the start of the line", () => {
    const text = "if (a) {\n    run()\n}\n"
    const at = text.indexOf("run")
    expect(fromIndentation(text, at, at + 5)).toBe(text.indexOf("    run"))
    expect(fromIndentation(text, at + 1, at + 5)).toBe(at + 1)
    expect(fromIndentation(text, at, at)).toBe(at)
    expect(fromIndentation(text, 0, 3)).toBe(0)
  })

  it("says what the prompt is for", () => {
    expect(promptText(true)).toContain("selected code")
    expect(promptText(false)).toContain("at the cursor")
  })
})

describe("inline edit: context sent with the selection", () => {
  it("sends the code on both sides of a short file whole", () => {
    expect(sliceContext("a\nb\nc\n", 2, 3)).toEqual({ before: "a\n", selection: "b", after: "\nc\n" })
  })

  it("cuts a long side on a whole line", () => {
    const text = "line one\nline two\nSELECTED\nline three\nline four\n"
    const start = text.indexOf("SELECTED")
    const end = start + "SELECTED".length
    expect(sliceContext(text, start, end, 12)).toEqual({
      before: "line two\n",
      selection: "SELECTED",
      after: "\nline three\n",
    })
    // A side shorter than one whole line sends nothing but the line break.
    expect(sliceContext(text, start, end, 8)).toEqual({ before: "", selection: "SELECTED", after: "\n" })
  })
})

describe("inline edit: where the suggestion is after a change", () => {
  const range = { start: 10, end: 20 }

  it("moves with a change before it and stays for one after it", () => {
    expect(moveRange(range, [{ offset: 0, length: 0, text: "abc" }])).toEqual({ start: 13, end: 23 })
    expect(moveRange(range, [{ offset: 2, length: 5, text: "" }])).toEqual({ start: 5, end: 15 })
    expect(moveRange(range, [{ offset: 25, length: 3, text: "x" }])).toEqual(range)
    // Typing right before or right after it is outside it.
    expect(moveRange(range, [{ offset: 10, length: 0, text: "x" }])).toEqual({ start: 11, end: 21 })
    expect(moveRange(range, [{ offset: 20, length: 0, text: "x" }])).toEqual(range)
  })

  it("is settled by a change that touches it", () => {
    expect(moveRange(range, [{ offset: 15, length: 1, text: "y" }])).toBeUndefined()
    expect(moveRange(range, [{ offset: 5, length: 10, text: "" }])).toBeUndefined()
    // An empty suggestion (the selection was deleted) is touched by typing where it was.
    expect(moveRange({ start: 4, end: 4 }, [{ offset: 4, length: 0, text: "x" }])).toBeUndefined()
  })

  it("applies several changes of one event from the last back", () => {
    const changes = [
      { offset: 0, length: 0, text: "ab" },
      { offset: 30, length: 0, text: "zz" },
    ]
    expect(moveRange(range, changes)).toEqual({ start: 12, end: 22 })
  })
})

// ---------------------------------------------------------------------------------------------
// The VS Code side, against a small editor that keeps text, offsets and change events.

type Pos = { line: number; character: number }

// Like VS Code: offsets count a CRLF line break as two characters, positions never point inside one.
class Doc {
  uri = { scheme: "file", fsPath: "/repo/src/f.ts", toString: () => "file:///repo/src/f.ts" }
  languageId = "typescript"
  version = 1
  isClosed = false
  newline: string
  /** vscode.EndOfLine: 1 is LF, 2 is CRLF. */
  eol: number
  constructor(public text: string) {
    this.newline = text.includes("\r\n") ? "\r\n" : "\n"
    this.eol = this.newline === "\r\n" ? 2 : 1
  }
  offsetAt(pos: Pos) {
    const lines = this.text.split(this.newline)
    let offset = 0
    for (let i = 0; i < pos.line; i++) offset += lines[i].length + this.newline.length
    return offset + pos.character
  }
  positionAt(offset: number): Pos {
    const before = this.text.slice(0, offset).split(this.newline)
    return { line: before.length - 1, character: before[before.length - 1].length }
  }
  getText() {
    return this.text
  }
  lineAt(line: number) {
    const length = this.text.split(this.newline)[line].length
    return { range: new vscode.Range({ line, character: 0 }, { line, character: length }) }
  }
}

/** What the fake backend returns for a reply that never comes. */
const NEVER = "<never>"

describe("inline edit in the editor", () => {
  const saved = {
    window: { ...vscode.window },
    workspace: { ...vscode.workspace },
    commands: { ...vscode.commands },
    languages: { ...vscode.languages },
  }
  let doc: Doc
  let editor: {
    document: Doc
    selection: { start: Pos; end: Pos; active: Pos; isEmpty: boolean }
    decorations: unknown[]
  }
  let commands: Map<string, (...args: unknown[]) => unknown>
  let contexts: Map<string, unknown>
  let executed: string[]
  let messages: string[]
  let inputs: string[]
  let lenses: { provideCodeLenses: (doc: Doc) => Array<{ command: { command: string } }> }
  let hovers: { provideHover: (doc: Doc, pos: Pos) => { contents: { value: string } } | undefined }
  let changeListener: (event: unknown) => void
  let requests: Array<Record<string, unknown>>
  let reply: (params: Record<string, unknown>) => string
  /** Presses Cancel on the progress notification of the request in flight. */
  let cancel: () => void

  const select = (start: number, end: number) => {
    const s = doc.positionAt(start)
    const e = doc.positionAt(end)
    editor.selection = { start: s, end: e, active: e, isEmpty: start === end }
  }

  // Replaces text and reports it the way VS Code does.
  const change = (offset: number, length: number, text: string) => {
    doc.text = doc.text.slice(0, offset) + text + doc.text.slice(offset + length)
    doc.version++
    changeListener({ document: doc, contentChanges: [{ rangeOffset: offset, rangeLength: length, text }] })
  }

  const lensCommands = () => lenses.provideCodeLenses(doc).map((lens) => lens.command.command)

  beforeEach(() => {
    doc = new Doc("function f() {\n  return 0\n}\n")
    editor = { document: doc, selection: undefined as never, decorations: [] }
    commands = new Map()
    contexts = new Map()
    executed = []
    messages = []
    inputs = []
    requests = []
    reply = () => ""
    Object.assign(vscode.window, {
      activeTextEditor: editor,
      visibleTextEditors: [editor],
      createTextEditorDecorationType: () => ({ dispose() {} }),
      showInputBox: async () => inputs.shift(),
      withProgress: async (_options: unknown, task: (p: unknown, t: unknown) => Promise<unknown>) =>
        task(
          {},
          {
            onCancellationRequested: (listener: () => void) => {
              cancel = listener
              return { dispose() {} }
            },
          },
        ),
      showErrorMessage: async (text: string) => void messages.push(text),
      showWarningMessage: async (text: string) => void messages.push(text),
      showInformationMessage: async (text: string) => void messages.push(text),
      onDidChangeVisibleTextEditors: () => ({ dispose() {} }),
      onDidChangeActiveTextEditor: () => ({ dispose() {} }),
    })
    Object.assign(editor, {
      setDecorations: (_type: unknown, ranges: unknown[]) => {
        editor.decorations = ranges
      },
    })
    Object.assign(vscode.workspace, {
      textDocuments: [doc],
      getWorkspaceFolder: () => ({ uri: { fsPath: "/repo" } }),
      onDidChangeTextDocument: (listener: (event: unknown) => void) => {
        changeListener = listener
        return { dispose() {} }
      },
      onDidCloseTextDocument: () => ({ dispose() {} }),
      applyEdit: async (edit: { replacements: Array<{ range: { start: Pos; end: Pos }; text: string }> }) => {
        for (const { range, text } of edit.replacements) {
          const start = doc.offsetAt(range.start)
          // VS Code writes inserted text with the document's line breaks.
          change(start, doc.offsetAt(range.end) - start, text.replace(/\r?\n/g, doc.newline))
        }
        return true
      },
    })
    Object.assign(vscode.commands, {
      registerCommand: (id: string, run: (...args: unknown[]) => unknown) => {
        commands.set(id, run)
        return { dispose() {} }
      },
      executeCommand: async (id: string, ...args: unknown[]) => {
        if (id === "setContext") contexts.set(args[0] as string, args[1])
        else executed.push(id)
      },
    })
    Object.assign(vscode.languages, {
      registerCodeLensProvider: (_selector: unknown, provider: typeof lenses) => {
        lenses = provider
        return { dispose() {} }
      },
      registerHoverProvider: (_selector: unknown, provider: typeof hovers) => {
        hovers = provider
        return { dispose() {} }
      },
    })
    const connection = {
      getClientAsync: async () => ({
        inlineEdit: {
          generate: async (params: Record<string, unknown>, options: { signal: AbortSignal }) => {
            requests.push(params)
            const text = reply(params)
            // A reply that never comes: only aborting the request ends it.
            if (text === NEVER)
              return new Promise((_resolve, reject) =>
                options.signal.addEventListener("abort", () => reject(new Error("The operation was aborted"))),
              )
            return { data: { text } }
          },
        },
      }),
    }
    registerInlineEdit({ subscriptions: [] } as unknown as vscode.ExtensionContext, connection as never, {
      timeoutMs: 200,
    })
  })

  afterEach(() => {
    Object.assign(vscode.window, saved.window)
    Object.assign(vscode.workspace, saved.workspace)
    Object.assign(vscode.commands, saved.commands)
    Object.assign(vscode.languages, saved.languages)
  })

  const selectReturn = () => {
    const start = doc.text.indexOf("  return 0")
    select(start, start + "  return 0".length)
  }

  it("replaces the selection in place, highlights it, and Esc puts the original back", async () => {
    selectReturn()
    inputs.push("return 1 instead")
    reply = () => "  return 1"
    await commands.get(INLINE_EDIT_COMMAND)!()

    expect(requests).toEqual([
      {
        directory: "/repo",
        mode: "edit",
        instruction: "return 1 instead",
        selection: "  return 0",
        before: "function f() {\n",
        after: "\n}\n",
        language: "typescript",
        path: "src/f.ts",
      },
    ])
    expect(doc.text).toBe("function f() {\n  return 1\n}\n")
    expect(contexts.get(PENDING_CONTEXT)).toBe(true)
    expect(editor.decorations).toHaveLength(1)
    expect(lensCommands()).toEqual([ACCEPT_COMMAND, REJECT_COMMAND])

    await commands.get(REJECT_COMMAND)!()
    expect(doc.text).toBe("function f() {\n  return 0\n}\n")
    expect(contexts.get(PENDING_CONTEXT)).toBe(false)
    expect(editor.decorations).toHaveLength(0)
    expect(lensCommands()).toEqual([])
  })

  it("Ctrl+Enter keeps the edit", async () => {
    selectReturn()
    inputs.push("return 1")
    reply = () => "  return 1"
    await commands.get(INLINE_EDIT_COMMAND)!()
    await commands.get(ACCEPT_COMMAND)!()
    expect(doc.text).toBe("function f() {\n  return 1\n}\n")
    expect(contexts.get(PENDING_CONTEXT)).toBe(false)
    // Nothing is waiting, so Esc changes nothing.
    await commands.get(REJECT_COMMAND)!()
    expect(doc.text).toBe("function f() {\n  return 1\n}\n")
  })

  it("follows the suggestion when the user types above it, and keeps the file when they edit it", async () => {
    selectReturn()
    inputs.push("return 1")
    reply = () => "  return 1"
    await commands.get(INLINE_EDIT_COMMAND)!()

    change(0, 0, "// note\n")
    await commands.get(REJECT_COMMAND)!()
    expect(doc.text).toBe("// note\nfunction f() {\n  return 0\n}\n")

    selectReturn()
    inputs.push("return 1")
    await commands.get(INLINE_EDIT_COMMAND)!()
    const at = doc.text.indexOf("1")
    change(at, 1, "2")
    expect(contexts.get(PENDING_CONTEXT)).toBe(false)
    await commands.get(REJECT_COMMAND)!()
    expect(doc.text).toBe("// note\nfunction f() {\n  return 2\n}\n")
  })

  it("writes code at the cursor when nothing is selected", async () => {
    const at = doc.text.indexOf("}")
    select(at, at)
    inputs.push("log the call")
    reply = (params) => {
      expect(params.selection).toBe("")
      return "  console.log('f')\n"
    }
    await commands.get(INLINE_EDIT_COMMAND)!()
    expect(doc.text).toBe("function f() {\n  return 0\n  console.log('f')\n}\n")
    await commands.get(REJECT_COMMAND)!()
    expect(doc.text).toBe("function f() {\n  return 0\n}\n")
  })

  it("answers a question as a hover on the code and changes nothing", async () => {
    const at = doc.text.indexOf("return")
    select(at, at)
    inputs.push("? what does this return")
    reply = () => "It returns **0**."
    await commands.get(INLINE_EDIT_COMMAND)!()

    expect(requests[0]).toMatchObject({ mode: "ask", instruction: "what does this return", selection: "  return 0" })
    expect(doc.text).toBe("function f() {\n  return 0\n}\n")
    expect(executed).toContain("editor.action.showHover")
    expect(hovers.provideHover(doc, { line: 1, character: 4 })?.contents.value).toContain("It returns **0**.")
    expect(hovers.provideHover(doc, { line: 0, character: 2 })).toBeUndefined()
    expect(contexts.get(PENDING_CONTEXT)).not.toBe(true)
  })

  it("leaves a file that changed while waiting alone", async () => {
    selectReturn()
    inputs.push("return 1")
    reply = () => {
      doc.version++
      return "  return 1"
    }
    await commands.get(INLINE_EDIT_COMMAND)!()
    expect(doc.text).toBe("function f() {\n  return 0\n}\n")
    expect(messages[0]).toContain("file changed")
  })

  it("says so when no answer comes in time", async () => {
    selectReturn()
    inputs.push("return 1")
    reply = () => NEVER
    await commands.get(INLINE_EDIT_COMMAND)!()
    expect(messages).toHaveLength(1)
    expect(messages[0]).toMatch(/^CannonBolt could not edit the code: no answer within \d+ seconds\.$/)
    expect(doc.text).toBe("function f() {\n  return 0\n}\n")
  })

  it("stays quiet when the user cancels", async () => {
    selectReturn()
    inputs.push("return 1")
    reply = () => NEVER
    const running = commands.get(INLINE_EDIT_COMMAND)!() as Promise<void>
    await new Promise((resolve) => setTimeout(resolve, 20))
    cancel()
    await running
    expect(messages).toEqual([])
    expect(doc.text).toBe("function f() {\n  return 0\n}\n")
  })

  // Seen in the dev runtime (2026-12-12): selected from the first character after the indentation,
  // the model saw the line unindented and wrote its new lines one level too far left.
  it("sends a selection that starts in its line's indentation from the start of the line", async () => {
    const start = doc.text.indexOf("return 0")
    select(start, start + "return 0".length)
    inputs.push("return 1")
    reply = () => "  return 1"
    await commands.get(INLINE_EDIT_COMMAND)!()
    expect(requests[0]).toMatchObject({ before: "function f() {\n", selection: "  return 0" })
    expect(doc.text).toBe("function f() {\n  return 1\n}\n")
  })

  it("puts the original back exactly in a CRLF file when the reply has LF line breaks", async () => {
    doc = new Doc("function f() {\r\n  return 0\r\n}\r\n")
    editor.document = doc
    Object.assign(vscode.workspace, { textDocuments: [doc] })
    const start = doc.text.indexOf("  return 0")
    select(start, start + "  return 0".length)
    inputs.push("log, then return 1")
    reply = () => "  console.log('f')\n  return 1"
    await commands.get(INLINE_EDIT_COMMAND)!()
    expect(doc.text).toBe("function f() {\r\n  console.log('f')\r\n  return 1\r\n}\r\n")
    // The suggestion's range covers all of it, so Esc takes all of it back.
    await commands.get(REJECT_COMMAND)!()
    expect(doc.text).toBe("function f() {\r\n  return 0\r\n}\r\n")
  })

  it("does nothing when the prompt is dismissed", async () => {
    selectReturn()
    await commands.get(INLINE_EDIT_COMMAND)!()
    expect(requests).toEqual([])
  })
})

describe("inline edit keys", () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(__dirname, "../../package.json"), "utf8"))
  const binding = (command: string) =>
    pkg.contributes.keybindings.find((b: { command: string }) => b.command === command)

  it("opens with Ctrl+I in a writable editor, but not over an open suggestion list", () => {
    expect(binding(INLINE_EDIT_COMMAND)).toMatchObject({ key: "ctrl+i", mac: "cmd+i" })
    expect(binding(INLINE_EDIT_COMMAND).when).toBe("editorTextFocus && !editorReadonly && !suggestWidgetVisible")
  })

  it("keeps and undoes only while a suggestion is highlighted", () => {
    expect(binding(ACCEPT_COMMAND)).toMatchObject({ key: "ctrl+enter", mac: "cmd+enter" })
    expect(binding(ACCEPT_COMMAND).when).toContain(PENDING_CONTEXT)
    expect(binding(REJECT_COMMAND).key).toBe("escape")
    expect(binding(REJECT_COMMAND).when).toContain(PENDING_CONTEXT)
    expect(binding(REJECT_COMMAND).when).toContain("!suggestWidgetVisible")
  })

  it("is registered by the extension", () => {
    const source = fs.readFileSync(path.join(__dirname, "../../src/extension.ts"), "utf8")
    expect(source).toContain("registerInlineEdit(context, connectionService)")
    for (const id of [INLINE_EDIT_COMMAND, ACCEPT_COMMAND, REJECT_COMMAND]) {
      expect(pkg.contributes.commands.some((c: { command: string }) => c.command === id)).toBe(true)
    }
  })
})

// kilocode_change - new file (CannonBolt AG-016): inline edit (Ctrl+I) and quick ask.
//
// Ctrl+I in a file opens a prompt at the top of the editor. A request changes the selected code (or
// writes code at the cursor): the reply is applied in place and highlighted, its hover shows the code
// it replaced, and Ctrl+Enter keeps it while Esc puts the original back (also as CodeLens buttons).
// A request that starts with "?" asks about the code instead, and the answer opens as a hover on it.
// One model call through the agent's backend (POST /inline-edit) with the user's default model; the
// side panel is not opened. docs/SHORTCUTS.md lists the keys.
import * as vscode from "vscode"
import type { KiloConnectionService } from "../services/cli-backend/connection-service"
import { getErrorMessage } from "../kilo-provider-utils"
import {
  moveRange,
  parseRequest,
  promptText,
  fromIndentation,
  sliceContext,
  withLineBreaks,
  type PendingRange,
} from "./inline-edit-core"

export const INLINE_EDIT_COMMAND = "cannonbolt.agent.inlineEdit"
export const ACCEPT_COMMAND = "cannonbolt.agent.inlineEdit.accept"
export const REJECT_COMMAND = "cannonbolt.agent.inlineEdit.reject"
/** True while the active editor shows a suggested edit; the accept and reject keys need it. */
export const PENDING_CONTEXT = "cannonbolt.agent.inlineEdit.pending"

/** Longest wait for a reply; the backend gives up after 60 seconds and says so. */
const TIMEOUT_MS = 65_000

const KEEP_KEY = process.platform === "darwin" ? "⌘Enter" : "Ctrl+Enter"
const UNDO_KEY = "Esc"
/** Every document, file or not: the selector the CodeLens and hover providers use. */
const ALL_DOCUMENTS: vscode.DocumentSelector = { pattern: "**" }

interface Pending extends PendingRange {
  uri: string
  original: string
}

interface Answer extends PendingRange {
  uri: string
  text: string
}

export function registerInlineEdit(
  context: vscode.ExtensionContext,
  connectionService: KiloConnectionService,
  options: { timeoutMs?: number } = {},
) {
  const timeoutMs = options.timeoutMs ?? TIMEOUT_MS
  let pending: Pending | undefined
  let answer: Answer | undefined
  // Our own edits (applying or rejecting a suggestion) are not the user's changes.
  let applying = false

  const highlight = vscode.window.createTextEditorDecorationType({
    backgroundColor: new vscode.ThemeColor("diffEditor.insertedTextBackground"),
    overviewRulerColor: new vscode.ThemeColor("editorOverviewRuler.addedForeground"),
    overviewRulerLane: vscode.OverviewRulerLane.Left,
  })
  const lensesChanged = new vscode.EventEmitter<void>()

  const rangeIn = (document: vscode.TextDocument, range: PendingRange) =>
    new vscode.Range(document.positionAt(range.start), document.positionAt(range.end))

  const refresh = () => {
    for (const editor of vscode.window.visibleTextEditors) {
      if (pending && editor.document.uri.toString() === pending.uri) {
        const original = pending.original
        const fence = "`".repeat(Math.max(2, ...(original.match(/`+/g) ?? []).map((run) => run.length)) + 1)
        const hover = new vscode.MarkdownString(
          `**Suggested by CannonBolt.** ${KEEP_KEY} keeps it, ${UNDO_KEY} puts this back:\n\n${fence}${editor.document.languageId}\n${original}\n${fence}`,
        )
        editor.setDecorations(highlight, [{ range: rangeIn(editor.document, pending), hoverMessage: hover }])
      } else {
        editor.setDecorations(highlight, [])
      }
    }
    const active = vscode.window.activeTextEditor?.document.uri.toString()
    void vscode.commands.executeCommand("setContext", PENDING_CONTEXT, Boolean(pending && pending.uri === active))
    lensesChanged.fire()
  }

  const settle = () => {
    pending = undefined
    refresh()
  }

  const accept = () => {
    if (pending) settle()
  }

  const reject = async () => {
    const current = pending
    if (!current) return
    const document = vscode.workspace.textDocuments.find((doc) => doc.uri.toString() === current.uri)
    settle()
    if (!document) return
    const edit = new vscode.WorkspaceEdit()
    edit.replace(document.uri, rangeIn(document, current), current.original)
    applying = true
    try {
      await vscode.workspace.applyEdit(edit)
    } finally {
      applying = false
    }
  }

  const request = async () => {
    const editor = vscode.window.activeTextEditor
    if (!editor) return
    // A new request keeps the suggestion that is still waiting.
    accept()
    answer = undefined

    const selection = editor.selection
    const parsed = parseRequest(
      await vscode.window.showInputBox({
        title: "CannonBolt: Edit or Ask",
        prompt: promptText(!selection.isEmpty),
        placeHolder: selection.isEmpty ? "e.g. a function that parses the date" : "e.g. handle the empty case",
        ignoreFocusOut: true,
      }),
    )
    if (!parsed || editor.document.isClosed) return

    const document = editor.document
    // A question with nothing selected is about the cursor's line.
    const target = parsed.mode === "ask" && selection.isEmpty ? document.lineAt(selection.active.line).range : selection
    const start = fromIndentation(document.getText(), document.offsetAt(target.start), document.offsetAt(target.end))
    const end = document.offsetAt(target.end)
    const version = document.version
    const { before, selection: code, after } = sliceContext(document.getText(), start, end)
    const folder = vscode.workspace.getWorkspaceFolder(document.uri)?.uri.fsPath

    const controller = new AbortController()
    let cancelled = false
    const timer = setTimeout(() => controller.abort(), timeoutMs)
    let text: string
    try {
      text = await vscode.window.withProgress(
        {
          location: vscode.ProgressLocation.Notification,
          title: parsed.mode === "edit" ? "CannonBolt is editing…" : "CannonBolt is thinking…",
          cancellable: true,
        },
        async (_progress, token) => {
          token.onCancellationRequested(() => {
            cancelled = true
            controller.abort()
          })
          const client = await connectionService.getClientAsync(folder)
          const { data } = await client.inlineEdit.generate(
            {
              directory: folder,
              mode: parsed.mode,
              instruction: parsed.instruction,
              selection: code,
              before,
              after,
              language: document.languageId,
              path: vscode.workspace.asRelativePath(document.uri, false),
            },
            { throwOnError: true, signal: controller.signal },
          )
          return data.text
        },
      )
    } catch (error) {
      // The user's own Cancel needs no message. Running out of time does: it used to end silently.
      if (cancelled) return
      const reason = controller.signal.aborted
        ? `no answer within ${Math.ceil(timeoutMs / 1000)} seconds.`
        : getErrorMessage(error)
      void vscode.window.showErrorMessage(
        `CannonBolt could not ${parsed.mode === "edit" ? "edit the code" : "answer"}: ${reason}`,
      )
      return
    } finally {
      clearTimeout(timer)
    }

    if (parsed.mode === "ask") {
      answer = { uri: document.uri.toString(), start, end, text }
      const shown = vscode.window.activeTextEditor
      if (shown?.document.uri.toString() === answer.uri) {
        const at = document.positionAt(end)
        shown.selection = new vscode.Selection(document.positionAt(start), at)
        await vscode.commands.executeCommand("editor.action.showHover")
      }
      return
    }

    if (document.version !== version) {
      void vscode.window.showWarningMessage(
        "The file changed while CannonBolt was working, so its edit was not applied.",
      )
      return
    }
    // VS Code writes inserted text with the document's line breaks. The reply is converted first, so
    // the suggestion's range is measured on what lands in the file: in a CRLF file an LF reply used
    // to leave the range one character short per line, and Esc left the tail of the suggestion.
    const replacement = withLineBreaks(text, document.eol === vscode.EndOfLine.CRLF ? "\r\n" : "\n")
    if (replacement === code) {
      void vscode.window.showInformationMessage("CannonBolt suggested no change.")
      return
    }
    const edit = new vscode.WorkspaceEdit()
    edit.replace(document.uri, rangeIn(document, { start, end }), replacement)
    applying = true
    let applied = false
    try {
      applied = await vscode.workspace.applyEdit(edit)
    } finally {
      applying = false
    }
    if (!applied) return
    pending = { uri: document.uri.toString(), start, end: start + replacement.length, original: code }
    refresh()
  }

  context.subscriptions.push(
    highlight,
    lensesChanged,
    vscode.commands.registerCommand(INLINE_EDIT_COMMAND, request),
    vscode.commands.registerCommand(ACCEPT_COMMAND, accept),
    vscode.commands.registerCommand(REJECT_COMMAND, reject),
    vscode.languages.registerCodeLensProvider(ALL_DOCUMENTS, {
      onDidChangeCodeLenses: lensesChanged.event,
      provideCodeLenses: (document) => {
        if (!pending || document.uri.toString() !== pending.uri) return []
        const range = rangeIn(document, pending)
        return [
          new vscode.CodeLens(range, { title: `$(check) Keep (${KEEP_KEY})`, command: ACCEPT_COMMAND }),
          new vscode.CodeLens(range, { title: `$(discard) Undo (${UNDO_KEY})`, command: REJECT_COMMAND }),
        ]
      },
    }),
    vscode.languages.registerHoverProvider(ALL_DOCUMENTS, {
      provideHover: (document, position) => {
        if (!answer || document.uri.toString() !== answer.uri) return undefined
        const range = rangeIn(document, answer)
        if (!range.contains(position)) return undefined
        return new vscode.Hover(new vscode.MarkdownString(`**CannonBolt:** ${answer.text}`), range)
      },
    }),
    vscode.workspace.onDidChangeTextDocument((event) => {
      const uri = event.document.uri.toString()
      if (answer && answer.uri === uri && event.contentChanges.length > 0) answer = undefined
      if (applying || !pending || pending.uri !== uri || event.contentChanges.length === 0) return
      const moved = moveRange(
        pending,
        event.contentChanges.map((change) => ({
          offset: change.rangeOffset,
          length: change.rangeLength,
          text: change.text,
        })),
      )
      if (moved) {
        pending = { ...pending, ...moved }
        refresh()
      } else {
        // The user edited the suggestion, or undid it: what is in the file now stays.
        settle()
      }
    }),
    vscode.workspace.onDidCloseTextDocument((document) => {
      if (pending?.uri === document.uri.toString()) settle()
      if (answer?.uri === document.uri.toString()) answer = undefined
    }),
    vscode.window.onDidChangeVisibleTextEditors(() => refresh()),
    vscode.window.onDidChangeActiveTextEditor(() => refresh()),
  )
}

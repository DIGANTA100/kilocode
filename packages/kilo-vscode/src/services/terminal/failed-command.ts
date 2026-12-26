// kilocode_change - new file (CannonBolt ED-024): notices when a terminal command fails, and asks the
// agent to explain it. The output stays in memory until the user agrees to send what the dialog shows.
import * as vscode from "vscode"
import { createPrompt } from "../code-actions/support-prompt"
import { t } from "../i18n"
import { cleanTerminalOutput } from "./clean"
import { truncateTerminalOutput, type TerminalLimitOptions } from "./truncate"

export const EXPLAIN_ERROR_COMMAND = "cannonbolt.agent.terminalExplainError"
const CONTEXT_KEY = "cannonbolt.agent.terminalFailed"

/** Raw characters kept per running command. Errors are at the end, so the start goes first. */
const RAW_LIMIT = 200_000
const LIMITS = { lineLimit: 200, characterLimit: 16_000 }
const PREVIEW = { lineLimit: 24, characterLimit: 2_500 }
/** How long to wait for output that arrives after the command ended. */
const SETTLE_MS = 1_000
/** The exit codes of Ctrl+C: the user stopped the command, nothing failed. */
const STOPPED = new Set([130, -1073741510, 3221225786])
/** PowerShell reports 1 for every failure, Ctrl+C included, so look at what Ctrl+C leaves behind too. */
const STOPPED_OUTPUT = /(?:\^C|Control-C|Terminate batch job \(Y\/N\)\?.*)$/

export type FailedCommand = {
  command: string
  exitCode: number
  output: string
  cwd?: string
}

/** Opens the chat the user is using; the message goes there once they agree. */
export type OpenChat = () => Promise<{ postMessage(message: unknown): void }>

/** Both limits, lines first: `truncateTerminalOutput` alone skips the line limit once it cuts characters. */
function shorten(text: string, limits: Required<TerminalLimitOptions>): string {
  const lines = truncateTerminalOutput(text, { ...limits, characterLimit: 0 }).content
  return truncateTerminalOutput(lines, { ...limits, lineLimit: 0 }).content
}

type Recording = { text: () => string; done: Promise<void> }

function record(stream: AsyncIterable<string>): Recording {
  const chunks: string[] = []
  const state = { size: 0, cut: false }
  const read = async () => {
    for await (const chunk of stream) {
      chunks.push(chunk)
      state.size += chunk.length
      while (chunks.length > 1 && state.size > RAW_LIMIT) {
        state.size -= chunks.shift()!.length
        state.cut = true
      }
    }
  }
  return {
    done: read().catch((err) => console.error("[Kilo New] Failed to read terminal output:", err)),
    text: () => {
      const raw = chunks.join("")
      if (!state.cut && raw.length <= RAW_LIMIT) return raw
      // The cut may be inside a line or an escape sequence: start at the next line.
      const tail = raw.slice(-RAW_LIMIT)
      return tail.slice(tail.indexOf("\n") + 1)
    },
  }
}

export function failedCommandPrompt(failed: FailedCommand): string {
  const runs = [...`${failed.command}\n${failed.output}`.matchAll(/`{3,}/g)].map((match) => match[0].length)
  return createPrompt("TERMINAL_ERROR", {
    // Longer than any run of backticks inside, so the output can't close its own block.
    fence: "`".repeat(Math.max(2, ...runs) + 1),
    folder: failed.cwd ? ` in ${failed.cwd}` : "",
    command: failed.command,
    exitCode: String(failed.exitCode),
    output: failed.output || "(no output)",
  })
}

/** What the consent dialog shows. */
export function failedCommandDetail(failed: FailedCommand): string {
  const count = failed.output ? failed.output.split("\n").length : 0
  const command = shorten(failed.command, PREVIEW)
  const output = shorten(failed.output, PREVIEW)
  return [
    t("terminal.error.who"),
    `${t("terminal.error.command", { code: failed.exitCode })}\n${command}`,
    ...(failed.cwd ? [`${t("terminal.error.folder")}\n${failed.cwd}`] : []),
    count ? `${t("terminal.error.output", { count })}\n${output}` : t("terminal.error.noOutput"),
  ].join("\n\n")
}

export function registerFailedCommand(context: vscode.ExtensionContext, open: OpenChat): void {
  const recordings = new WeakMap<vscode.TerminalShellExecution, Recording>()
  const latest = new WeakMap<vscode.Terminal, vscode.TerminalShellExecution>()
  const failures = new WeakMap<vscode.Terminal, FailedCommand>()
  const bar = vscode.window.createStatusBarItem("cannonbolt.agent.terminalError", vscode.StatusBarAlignment.Left, 0)
  bar.name = t("terminal.error.button")
  bar.command = EXPLAIN_ERROR_COMMAND

  const current = () => {
    const terminal = vscode.window.activeTerminal
    return terminal ? failures.get(terminal) : undefined
  }

  const refresh = () => {
    const failed = current()
    void vscode.commands.executeCommand("setContext", CONTEXT_KEY, !!failed)
    if (!failed) {
      bar.hide()
      return
    }
    bar.text = `$(error) ${t("terminal.error.button")}`
    bar.tooltip = t("terminal.error.tooltip", {
      command: failed.command.split("\n")[0]!.slice(0, 80),
      code: failed.exitCode,
    })
    bar.show()
  }

  const started = (event: vscode.TerminalShellExecutionStartEvent) => {
    latest.set(event.terminal, event.execution)
    recordings.set(event.execution, record(event.execution.read()))
    if (failures.delete(event.terminal)) refresh()
  }

  const ended = async (event: vscode.TerminalShellExecutionEndEvent) => {
    const code = event.exitCode
    const command = event.execution.commandLine.value.trim()
    if (!code || STOPPED.has(code) || !command) return
    const recording = recordings.get(event.execution)
    if (recording) await Promise.race([recording.done, new Promise((done) => setTimeout(done, SETTLE_MS))])
    // Another command started in the meantime.
    if (latest.get(event.terminal) !== event.execution) return
    const text = cleanTerminalOutput(recording?.text() ?? "")
    if (STOPPED_OUTPUT.test(text)) return
    const output = shorten(text, LIMITS)
    failures.set(event.terminal, { command, exitCode: code, output, cwd: event.execution.cwd?.fsPath })
    refresh()
  }

  const explain = async () => {
    const failed = current()
    if (!failed) {
      await vscode.window.showInformationMessage(t("terminal.error.none"))
      return
    }
    const send = t("terminal.error.send")
    const edit = t("terminal.error.edit")
    const choice = await vscode.window.showInformationMessage(
      t("terminal.error.title"),
      { modal: true, detail: failedCommandDetail(failed) },
      send,
      edit,
    )
    if (choice !== send && choice !== edit) return
    const text = failedCommandPrompt(failed)
    const chat = await open()
    if (choice === send) {
      chat.postMessage({ type: "triggerTask", text, injectedTitle: "Explain a failed command" })
      return
    }
    chat.postMessage({ type: "appendChatBoxMessage", text })
    chat.postMessage({ type: "action", action: "focusInput" })
  }

  context.subscriptions.push(
    bar,
    vscode.window.onDidStartTerminalShellExecution(started),
    vscode.window.onDidEndTerminalShellExecution((event) => void ended(event)),
    vscode.window.onDidChangeActiveTerminal(refresh),
    vscode.commands.registerCommand(EXPLAIN_ERROR_COMMAND, explain),
  )
}

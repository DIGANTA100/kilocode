// kilocode_change - new file (CannonBolt AG-016): inline edit (Ctrl+I) and quick ask, the parts that
// need no editor. inline-edit.ts wires them to VS Code; nothing here imports vscode, so tests read it
// directly.

export type InlineMode = "edit" | "ask"

export interface InlineRequest {
  mode: InlineMode
  instruction: string
}

/** Code sent on each side of the selection, as context. A whole file is not sent. */
export const CONTEXT_CHARS = 6000

/**
 * Reads what the user typed in the inline prompt. A leading "?" asks about the code instead of
 * changing it. Nothing (or only "?") means the prompt was dismissed.
 */
export function parseRequest(input: string | undefined): InlineRequest | undefined {
  const text = (input ?? "").trim()
  if (text.startsWith("?")) {
    const question = text.slice(1).trim()
    return question ? { mode: "ask", instruction: question } : undefined
  }
  return text ? { mode: "edit", instruction: text } : undefined
}

/**
 * The selection and up to `limit` characters of code on each side of it. A side that is cut short
 * starts or ends on a whole line, so the model never sees half a line.
 */
export function sliceContext(text: string, start: number, end: number, limit = CONTEXT_CHARS) {
  let before = text.slice(Math.max(0, start - limit), start)
  if (start - limit > 0) {
    const line = before.indexOf("\n")
    before = line >= 0 ? before.slice(line + 1) : ""
  }
  let after = text.slice(end, end + limit)
  if (end + limit < text.length) {
    const line = after.lastIndexOf("\n")
    after = line >= 0 ? after.slice(0, line + 1) : ""
  }
  return { before, selection: text.slice(start, end), after }
}

/**
 * Where a selection that starts inside its line's indentation is sent from: the start of the
 * line. The model then sees the code at its real indentation and writes the new lines to match;
 * from the first character after the indentation it saw the line unindented, and its new lines
 * came out one level too far left. Any other start, and an empty selection, stay as they are.
 */
export function fromIndentation(text: string, start: number, end: number) {
  if (start >= end) return start
  const line = text.lastIndexOf("\n", start - 1) + 1
  return /^[ \t]*$/.test(text.slice(line, start)) ? line : start
}

/** A suggested edit waiting to be accepted or rejected, by character offsets in its document. */
export interface PendingRange {
  start: number
  end: number
}

/** One content change, as VS Code reports it: offsets are in the document before the change. */
export interface TextChange {
  offset: number
  length: number
  text: string
}

/**
 * Where the suggested code is after the document changed. A change before it moves it, one after
 * it leaves it; one that touches it (the user edited the suggestion, or undid it) returns
 * undefined: the suggestion is then no longer pending, and what is in the file stays.
 */
export function moveRange(range: PendingRange, changes: readonly TextChange[]): PendingRange | undefined {
  // Changes in one event do not overlap; applied from the last one back, each offset stays valid.
  const ordered = [...changes].sort((a, b) => b.offset - a.offset)
  let { start, end } = range
  for (const change of ordered) {
    const changeEnd = change.offset + change.length
    if (change.offset >= end && !(change.length === 0 && change.offset === end && start === end)) continue
    if (changeEnd <= start && !(change.length === 0 && change.offset === start && start === end)) {
      const delta = change.text.length - change.length
      start += delta
      end += delta
      continue
    }
    return undefined
  }
  return { start, end }
}

/** The text with every line break written as `newline` (the document's: "\n" or "\r\n"). */
export function withLineBreaks(text: string, newline: "\n" | "\r\n") {
  return text.replace(/\r?\n/g, newline)
}

/** What the inline prompt says, for an empty selection or a selected range. */
export function promptText(hasSelection: boolean) {
  return hasSelection
    ? "Describe the change to the selected code, or start with ? to ask about it"
    : "Describe the code to write at the cursor, or start with ? to ask about this line"
}

// kilocode_change - new file (CannonBolt AG-020): the findings of a finished `/review`, read from the
// report the agent writes, so the Changes view can show each one as a comment on its line.
//
// The report's form is fixed by packages/opencode/src/kilocode/review/review.txt: a "## Local Review for
// **scope**" header, one "#### N. [SEVERITY] `file:line`: title" block per finding, and a table with the
// same findings. The blocks carry the explanation, so they win; the table is used when there are none.

export type FindingSeverity = "critical" | "warning" | "suggestion"

export interface ReviewFinding {
  id: string
  file: string
  line: number
  severity: FindingSeverity
  /** Markdown: the title in bold, then the problem and the suggested fix. */
  comment: string
}

export interface ReviewFindings {
  /** Which Changes source holds the reviewed lines. */
  scope: "branch" | "staged"
  /** The base a branch review compared with. */
  base?: string
  findings: ReviewFinding[]
}

export function isFindingSeverity(value: unknown): value is FindingSeverity {
  return value === "critical" || value === "warning" || value === "suggestion"
}

/** A finding's Markdown as the plain lines a short preview has room for. */
export function findingPreview(comment: string): string {
  return comment
    .replace(/\*\*(.+?)\*\*/g, "$1")
    .replace(/`([^`\n]+)`/g, "$1")
    .replace(/\n{2,}/g, "\n")
}

const TEXT_LIMIT = 500_000
const COMMENT_LIMIT = 20_000
const FINDING_LIMIT = 100

const HEADER = /^##\s+(?:Local|Code) Review for \*\*([^*]+)\*\*(.*)$/i
const FINDING = /^#{2,6}\s*\d+[.)]\s*\*{0,2}\[(CRITICAL|WARNING|SUGGESTION)\]\*{0,2}\s*(.+)$/i
const ROW = /^\|\s*\*{0,2}(CRITICAL|WARNING|SUGGESTION)\*{0,2}\s*\|\s*`?([^|`]+?)`?\s*\|\s*(.+?)\s*\|\s*$/i
const LOCATION = /^(.+?):(\d+)(?:\s*[-–,:].*)?$/

// Commit and pull request reviews are about code that may not be checked out, so they stay in the chat.
const SCOPES: Record<string, ReviewFindings["scope"] | undefined> = {
  "staged changes": "staged",
  "unpushed commits": "branch",
  "uncommitted changes": "branch",
  "worktree changes": "branch",
  "branch diff": "branch",
}

type Found = Omit<ReviewFinding, "id">
type Place = { file: string; line: number }

/** A ref the report names ends up as a git argument: take only a plain branch, tag or commit name. */
function safeRef(value: string | undefined): string | undefined {
  if (!value || value.length > 256 || value.includes("..")) return undefined
  return /^[A-Za-z0-9][\w./+-]*$/.test(value) ? value : undefined
}

function location(value: string): Place | undefined {
  const match = value.trim().match(LOCATION)
  if (!match) return undefined
  const file = match[1]!.trim().replaceAll("\\", "/").replace(/^\.\//, "")
  const line = Number(match[2])
  if (!file || file.length > 4_096 || file.split("/").includes("..")) return undefined
  if (!Number.isSafeInteger(line) || line < 1) return undefined
  return { file, line }
}

/** `path:line` with or without backticks, then the title. */
function heading(value: string): (Place & { title: string }) | undefined {
  const match = value.match(/^`([^`]+)`\s*(.*)$/) ?? value.match(/^(\S+:\d+(?:-\d+)?)(?=[\s:—–-]|$)(.*)$/)
  const at = match ? location(match[1]!) : undefined
  if (!match || !at) return undefined
  return { ...at, title: match[2]!.replace(/^\s*[:—–-]\s*/, "").trim() }
}

function clean(lines: string[]): string {
  return lines
    .filter((line) => !/^\s*\*\*Confidence:?\*\*/i.test(line))
    .join("\n")
    .replace(/^\s*\*\*Problem:?\*\*:?[ \t]*/im, "")
    .replace(/\n\s*---\s*$/, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim()
}

function compose(title: string, body: string): string {
  const text = [title && `**${title}**`, body].filter(Boolean).join("\n\n")
  return text.length > COMMENT_LIMIT ? `${text.slice(0, COMMENT_LIMIT)}…` : text
}

/** The report's lines, each marked when it sits in a code block: a heading there is suggested code. */
function scan(text: string): { line: string; code: boolean }[] {
  let fence: string | undefined
  return text.split(/\r?\n/).map((line) => {
    const mark = line.match(/^\s*(`{3,}|~{3,})/)?.[1]
    if (!fence) {
      fence = mark
      return { line, code: mark !== undefined }
    }
    if (mark && mark[0] === fence[0] && mark.length >= fence.length && line.trim() === mark) fence = undefined
    return { line, code: true }
  })
}

/** The findings below the header: from the detailed blocks, or from the table when there are none. */
function collect(lines: ReturnType<typeof scan>): Found[] {
  const details: Found[] = []
  const rows: Found[] = []
  let open: { at: Place & { title: string }; severity: FindingSeverity; body: string[] } | undefined
  const close = () => {
    if (open) {
      const { at, severity, body } = open
      details.push({ file: at.file, line: at.line, severity, comment: compose(at.title, clean(body)) })
    }
    open = undefined
  }

  for (const { line, code } of lines) {
    if (code) {
      open?.body.push(line)
      continue
    }
    const found = line.match(FINDING)
    const at = found ? heading(found[2]!.trim()) : undefined
    if (found && at) {
      close()
      open = { at, severity: found[1]!.toLowerCase() as FindingSeverity, body: [] }
      continue
    }
    // Any other heading ends the finding: the next one, or the recommendation after the last.
    if (/^#{1,4}\s/.test(line)) close()
    if (open) {
      open.body.push(line)
      continue
    }
    const row = line.match(ROW)
    const place = row ? location(row[2]!) : undefined
    if (row && place)
      rows.push({ ...place, severity: row[1]!.toLowerCase() as FindingSeverity, comment: compose(row[3]!, "") })
  }
  close()
  return (details.length > 0 ? details : rows).slice(0, FINDING_LIMIT)
}

/**
 * Read a review report. Returns undefined when the text is not a report, when it has no findings, or when
 * the reviewed scope has no matching Changes source. `id` makes the finding ids stable, so showing the same
 * report twice does not add a second copy.
 */
export function parseReviewFindings(text: string, id: string): ReviewFindings | undefined {
  // Every answer in the chat goes through here, so leave quickly when it is not a report.
  if (text.length > TEXT_LIMIT || !text.includes(" Review for **")) return undefined
  const lines = scan(text)
  const start = lines.findIndex((item) => !item.code && HEADER.test(item.line))
  if (start < 0) return undefined
  const header = lines[start]!.line.match(HEADER)!
  const name = header[1]!.trim().toLowerCase()
  const scope = SCOPES[name]
  if (!scope) return undefined
  const base = name === "branch diff" ? safeRef(header[2]!.match(/(?:->|→)\s*`?([^`\s]+)`?/)?.[1]) : undefined

  const list = collect(lines.slice(start + 1))
  if (list.length === 0) return undefined
  return {
    scope,
    ...(base ? { base } : {}),
    findings: list.map((item, index) => ({ id: `review:${id}:${index + 1}`, ...item })),
  }
}

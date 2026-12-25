// kilocode_change - new file (CannonBolt AG-020): put a review's findings on their lines in the Changes view.
import { batch, createEffect, createSignal, onCleanup, untrack } from "solid-js"
import type { ReviewFinding } from "../../src/shared/review-findings"
import type { WorktreeFileDiff } from "../src/types/messages"
import { parsePatch } from "./remote-comments"
import { extractLines, lineCount, type ReviewComment } from "./review-comments"

/** How long a finding may wait for its file or line once the diff is there (it may still be refreshing). */
const SETTLE_MS = 5_000
/** How long to wait for a diff that never comes. */
const GIVE_UP_MS = 60_000

/** The diff a finding's path means. Reports also use absolute paths, or paths from a parent folder. */
function findingDiff(file: string, diffs: WorktreeFileDiff[]): WorktreeFileDiff | undefined {
  const exact = diffs.find((diff) => diff.file === file)
  if (exact) return exact
  const near = diffs.filter((diff) => file.endsWith(`/${diff.file}`) || diff.file.endsWith(`/${file}`))
  return near.length === 1 ? near[0] : undefined
}

function shown(diff: WorktreeFileDiff, line: number): boolean {
  if (!diff.patch) return line <= lineCount(diff.after)
  return parsePatch(diff.patch)?.lines.some((item) => item.mark !== "-" && item.next === line) ?? false
}

export interface Placement {
  placed: ReviewComment[]
  /** Not placed with these diffs: the file or the line is not shown, or the file is not loaded yet. */
  rest: ReviewFinding[]
  /** Files whose content must be loaded first. */
  request: string[]
}

export function placeFindings(findings: ReviewFinding[], diffs: WorktreeFileDiff[]): Placement {
  const result: Placement = { placed: [], rest: [], request: [] }
  for (const finding of findings) {
    const diff = findingDiff(finding.file, diffs)
    if (!diff || diff.kind === "image") {
      result.rest.push(finding)
      continue
    }
    if (diff.summarized === true) {
      if (!diff.failed && !result.request.includes(diff.file)) result.request.push(diff.file)
      result.rest.push(finding)
      continue
    }
    if (!shown(diff, finding.line)) {
      result.rest.push(finding)
      continue
    }
    result.placed.push({
      id: finding.id,
      file: diff.file,
      side: "additions",
      line: finding.line,
      comment: finding.comment,
      selectedText: extractLines(diff.after, finding.line, finding.line),
      severity: finding.severity,
    })
  }
  return result
}

interface Options {
  /** The diffs of the view with this key, or undefined until they have been loaded once. */
  diffs: (key: string) => WorktreeFileDiff[] | undefined
  request: (key: string, file: string) => void
  comments: (key: string) => ReviewComment[]
  setComments: (key: string, comments: ReviewComment[]) => void
  /** Findings that have no line in the view. They stay in the chat. */
  unplaced: (count: number) => void
  settle?: number
}

/** Places findings as the diffs arrive, then points the view at the first one. */
export function createFindingPlacement(opts: Options) {
  const [waiting, setWaiting] = createSignal<{ key: string; findings: ReviewFinding[] }>()
  const [focus, setFocus] = createSignal<{ key: string; id: string; file: string }>()
  const requested = new Set<string>()
  let timer: ReturnType<typeof setTimeout> | undefined
  let settling = false

  const stop = () => {
    clearTimeout(timer)
    timer = undefined
    settling = false
    requested.clear()
  }

  const finish = () => {
    const rest = waiting()?.findings.length ?? 0
    stop()
    setWaiting(undefined)
    if (rest > 0) opts.unplaced(rest)
  }

  const cancel = () => {
    stop()
    batch(() => {
      setWaiting(undefined)
      setFocus(undefined)
    })
  }

  const show = (key: string, findings: ReviewFinding[]) => {
    cancel()
    timer = setTimeout(finish, GIVE_UP_MS)
    setWaiting({ key, findings })
  }

  const place = (item: { key: string; findings: ReviewFinding[] }, diffs: WorktreeFileDiff[]) => {
    const { placed, rest, request } = placeFindings(item.findings, diffs)
    if (rest.length === 0) stop()
    else if (!settling) {
      settling = true
      clearTimeout(timer)
      timer = setTimeout(finish, opts.settle ?? SETTLE_MS)
    }
    batch(() => {
      if (placed.length > 0) {
        // Showing the same report again keeps comments that are still there, with any edits.
        const current = opts.comments(item.key)
        const ids = new Set(current.map((comment) => comment.id))
        opts.setComments(item.key, [...current, ...placed.filter((comment) => !ids.has(comment.id))])
        if (!focus()) setFocus({ key: item.key, id: placed[0]!.id, file: placed[0]!.file })
        setWaiting(rest.length > 0 ? { key: item.key, findings: rest } : undefined)
      }
      for (const file of request) {
        if (requested.has(file)) continue
        requested.add(file)
        opts.request(item.key, file)
      }
    })
  }

  createEffect(() => {
    const item = waiting()
    const diffs = item && opts.diffs(item.key)
    if (diffs) untrack(() => place(item, diffs))
  })
  onCleanup(stop)

  return {
    show,
    /** Forget findings that are still waiting, for example when another diff is opened. */
    cancel,
    focus: (key: string | undefined) => {
      const target = focus()
      return target && target.key === key ? target : undefined
    },
    clearFocus: () => setFocus(undefined),
  }
}

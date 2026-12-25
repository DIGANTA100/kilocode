// kilocode_change - new file (CannonBolt AG-020)
import assert from "node:assert/strict"
import type { ReviewFinding } from "../../src/shared/review-findings"
import type { WorktreeFileDiff } from "../../webview-ui/src/types/messages"
import type { ReviewComment } from "../../webview-ui/diff-viewer/review-comments"
import { harness } from "./comment-harness"

const { root, node, wait, mount } = await harness<{ type: string }>()
const posted: Array<{ type: string; [key: string]: unknown }> = []
Object.assign(globalThis, {
  acquireVsCodeApi: () => ({
    postMessage: (message: { type: string }) => posted.push(message),
    getState: () => undefined,
    setState: () => undefined,
  }),
})
const { createSignal } = await import("solid-js")
const { ServerContext } = await import("../../webview-ui/src/context/server")
const { ReviewFindingsBar } = await import("../../webview-ui/src/components/chat/ReviewFindingsBar")
const { createAgentFindings } = await import("../../webview-ui/agent-manager/agent-findings")
const { createFindingPlacement } = await import("../../webview-ui/diff-viewer/review-findings")
const { buildReviewAnnotation, labels } = await import("../../webview-ui/diff-viewer/review-annotations")
const { createCommentMarkdown } = await import("../../webview-ui/diff-viewer/comment-markdown")
const { ReviewComments } = await import("../../webview-ui/src/components/chat/ReviewComments")
const { useLanguage } = await import("../../webview-ui/src/context/language")
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

const report = [
  "## Local Review for **branch diff**: `task` -> `origin/dev`",
  "",
  "#### 1. [CRITICAL] `a.ts:2`: Breaks the build",
  "",
  "**Problem:** `TWO` is not defined.",
  "",
  "#### 2. [WARNING] `gone.ts:1`: Not in this diff",
  "",
  "**Problem:** Elsewhere.",
].join("\n")
const diff = (extra: Partial<WorktreeFileDiff> = {}): WorktreeFileDiff => ({
  file: "a.ts",
  before: "one\ntwo\n",
  after: "one\nTWO\n",
  additions: 1,
  deletions: 1,
  patch: "@@ -1,2 +1,2 @@\n one\n-two\n+TWO\n",
  ...extra,
})
const finding = (id: string, file: string, line: number): ReviewFinding => ({
  id,
  file,
  line,
  severity: "warning",
  comment: "text",
})

const [part, setPart] = createSignal({ id: "part", sessionID: "session", type: "text", text: report } as never)
const [done, setDone] = createSignal(false)
const [git, setGit] = createSignal(true)
const [manager, setManager] = createSignal(false)
const [context, setContext] = createSignal("wt")
const [scope, setScope] = createSignal("wt#branch")
const [diffs, setDiffs] = createSignal<Record<string, WorktreeFileDiff[]>>({})
const [comments, setComments] = createSignal<Record<string, ReviewComment[]>>({})
const [remote, setRemote] = createSignal<object>()
const log: string[] = []
const unplaced: number[] = []
const ready = Promise.withResolvers<{
  agent: ReturnType<typeof createAgentFindings>
  placement: ReturnType<typeof createFindingPlacement>
  annotate: (comment: ReviewComment) => HTMLElement
}>()

const Probe = () => {
  const { t } = useLanguage()
  const markdown = createCommentMarkdown()
  const agent = createAgentFindings({
    context: () => (manager() ? context() : undefined),
    project: () => "project",
    current: () => "session",
    sessions: () => [],
    managed: () => [{ id: "session", worktreeId: "wt" }] as never,
    selected: scope,
    remote,
    diffs: (project, id) => diffs()[`${project}/${id}`],
    request: (id, file) => log.push(`load ${id} ${file}`),
    comments: (id) => comments()[id] ?? [],
    setComments: (id, next) => setComments((prev) => ({ ...prev, [id]: next })),
    select: (id) => {
      log.push(`select ${id}`)
      setScope(id)
    },
    selectBase: (base) => log.push(`base ${base}`),
    show: () => log.push("show"),
    unplaced: (count) => unplaced.push(count),
  })
  const placement = createFindingPlacement({
    diffs: (key) => diffs()[key],
    request: (key, file) => log.push(`load ${key} ${file}`),
    comments: (key) => comments()[key] ?? [],
    setComments: (key, next) => setComments((prev) => ({ ...prev, [key]: next })),
    unplaced: (count) => unplaced.push(count),
    settle: 30,
  })
  const annotate = (comment: ReviewComment) =>
    buildReviewAnnotation(
      {
        side: "additions",
        lineNumber: comment.line,
        metadata: { type: "comment", comment, file: comment.file, side: "additions", line: comment.line },
      },
      { diffs: [], editing: null, markdown, labels: labels(t), activeTerminalId: () => undefined } as never,
    )!
  ready.resolve({ agent, placement, annotate })
  return (
    <ServerContext.Provider value={{ gitInstalled: git } as never}>
      <ReviewFindingsBar part={part()} done={done()} />
    </ServerContext.Provider>
  )
}
const dispose = mount(() => <Probe />)
const { agent, placement, annotate } = await ready.promise
const bar = () => root.querySelector<HTMLButtonElement>('[data-component="review-findings-bar"]')

// The button appears when the report is finished, counts by severity, and needs git.
assert.equal(bar(), null, "not while the report is still being written")
setDone(true)
assert.match(bar()!.textContent!, /Show findings in Changes/)
assert.deepEqual(
  [...bar()!.querySelectorAll("[data-severity]")].map((item) => item.textContent),
  ["Critical 1", "Warning 1"],
)
setGit(false)
assert.equal(bar(), null)
setGit(true)
setDone(false)
setPart({ id: "part", sessionID: "session", type: "text", text: report, time: { start: 1, end: 2 } } as never)
assert.ok(bar(), "the fix question follows in the same message, so the text's own end is enough")

// Outside the Agent Manager the extension opens the changes.
bar()!.click()
assert.deepEqual(posted.at(-1), { type: "openReviewFindings", id: "part", text: report, sessionID: "session" })

// In the Agent Manager its own panel opens on the reviewed diff.
posted.length = 0
setManager(true)
setScope("wt#staged")
bar()!.click()
assert.equal(posted.length, 0)
assert.deepEqual(log.splice(0), ["select wt#branch", "base origin/dev", "show"])
setDiffs({ "project/wt#branch": [diff({ summarized: true, patch: undefined, before: "", after: "" })] })
assert.deepEqual(log.splice(0), ["load wt#branch a.ts"])
assert.equal(comments()["wt#branch"], undefined, "nothing is placed before the content is there")
setDiffs({ "project/wt#branch": [diff()] })
const placed = comments()["wt#branch"]!
assert.deepEqual(
  placed.map(({ id, file, line, severity }) => ({ id, file, line, severity })),
  [{ id: "review:part:1", file: "a.ts", line: 2, severity: "critical" }],
)
assert.equal(agent.focus("wt#branch")?.id, "review:part:1")
assert.equal(agent.focus("wt#staged"), undefined)
setRemote({})
assert.equal(agent.focus("wt#branch"), undefined, "an opened pull request comment takes over")

// Showing the report again keeps the edits made meanwhile, and adds no second copy.
setComments({ "wt#branch": [{ ...placed[0]!, comment: "edited" }] })
bar()!.click()
assert.deepEqual(
  comments()["wt#branch"]!.map((item) => item.comment),
  ["edited"],
)
// Leaving for another scope drops what was still waited for, without a message about it.
setScope("wt#staged")
assert.deepEqual(unplaced, [])

// A session of another worktree is not shown in this one.
setContext("other")
log.length = 0
bar()!.click()
assert.deepEqual(log, [])
assert.equal(posted.at(-1)?.type, "openReviewFindings")

// Findings without a line are reported once the diff had time to refresh.
setDiffs({ x: [diff()] })
placement.show("x", [finding("1", "a.ts", 2), finding("2", "a.ts", 50), finding("3", "gone.ts", 1)])
assert.equal(comments()["x"]!.length, 1)
assert.deepEqual(unplaced, [])
await sleep(60)
assert.deepEqual(unplaced, [2])
setDiffs({ x: [diff(), diff({ file: "gone.ts" })] })
assert.equal(comments()["x"]!.length, 1, "too late: the user was told")

// The comment shows its severity and its Markdown, and can be found by its id.
const card = annotate(placed[0]!)
root.append(card)
await wait()
assert.equal(card.dataset.severity, "critical")
assert.equal(card.dataset.threadId, "review:part:1")
assert.equal(node(".am-annotation-severity", card).textContent, "Critical")
assert.equal(node("strong", card).textContent, "Breaks the build")
assert.equal(node("code", card).textContent, "TWO")
const plain = annotate({ ...placed[0]!, id: "mine", severity: undefined, comment: "**as typed**" })
assert.equal(plain.dataset.severity, undefined)
assert.match(plain.textContent!, /\*\*as typed\*\*/)
dispose()

// Sent to the chat, a finding reads as text in its short form and as Markdown when opened.
const own = { ...placed[0]!, id: "mine", severity: undefined, comment: "**as typed**" }
const close = mount(() => <ReviewComments comments={[placed[0]!, own]} variant="message" />)
const rows = [...root.querySelectorAll(".prompt-review-row")]
const short = rows.map((row) => row.querySelector(".prompt-review-row-preview")!.textContent!)
assert.ok(short[0]!.startsWith("Breaks the build\nTWO is not defined."), short[0])
assert.equal(short[1], "**as typed**")
for (const row of rows) row.querySelector<HTMLButtonElement>(".prompt-review-row-main")!.click()
await wait()
assert.equal(node(".prompt-review-row-text strong", rows[0]!).textContent, "Breaks the build")
assert.equal(node(".prompt-review-row-text", rows[1]!).textContent, "**as typed**")
close()

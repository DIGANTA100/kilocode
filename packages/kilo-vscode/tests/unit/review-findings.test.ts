// kilocode_change - new file (CannonBolt AG-020)
import { describe, expect, it } from "bun:test"
import { handleEditorAction } from "../../src/kilo-provider/editor-actions"
import { formatReviewCommentsMarkdown, parseReview } from "../../src/shared/review-comments"
import { parseReviewFindings, type ReviewFinding } from "../../src/shared/review-findings"
import { placeFindings } from "../../webview-ui/diff-viewer/review-findings"
import type { WorktreeFileDiff } from "../../webview-ui/src/types/messages"
import { fixture } from "../fixtures/run"

const report = [
  "## Local Review for **uncommitted changes**",
  "",
  "### Summary",
  "Adds a discount.",
  "",
  "### Issues Found",
  "| Severity | File:Line | Issue |",
  "|---|---|---|",
  "| CRITICAL | src/price.ts:3 | Discount can go below zero |",
  "| WARNING | src/cart.ts:12 | Total is read before it is set |",
  "",
  "### Detailed Findings",
  "",
  "#### 1. [CRITICAL] `src/price.ts:3`: Discount can go below zero",
  "",
  "**Confidence:** 95%",
  "",
  "**Problem:** A discount above 100 makes the price negative.",
  "",
  "**Suggestion:** Clamp it:",
  "",
  "```ts",
  "#### 9. [WARNING] `src/fake.ts:1`: a heading inside the suggested code",
  "Math.max(0, price)",
  "```",
  "",
  "#### 2. [WARNING] `src/cart.ts:12-14`: Total is read before it is set",
  "",
  "**Confidence:** 90%",
  "",
  "**Problem:** `total` is undefined on the first call.",
  "",
  "### Recommendation",
  "**NEEDS CHANGES** - Issues must be addressed before merging or committing",
].join("\n")

const header = (value: string) => report.replace("## Local Review for **uncommitted changes**", value)

describe("parseReviewFindings", () => {
  it("reads every finding with its place, severity and explanation", () => {
    const review = parseReviewFindings(report, "part")!
    expect(review.scope).toBe("branch")
    expect(review.base).toBeUndefined()
    expect(review.findings.map(({ id, file, line, severity }) => ({ id, file, line, severity }))).toEqual([
      { id: "review:part:1", file: "src/price.ts", line: 3, severity: "critical" },
      { id: "review:part:2", file: "src/cart.ts", line: 12, severity: "warning" },
    ])
    expect(review.findings[0]!.comment).toBe(
      [
        "**Discount can go below zero**",
        "",
        "A discount above 100 makes the price negative.",
        "",
        "**Suggestion:** Clamp it:",
        "",
        "```ts",
        "#### 9. [WARNING] `src/fake.ts:1`: a heading inside the suggested code",
        "Math.max(0, price)",
        "```",
      ].join("\n"),
    )
    expect(review.findings[1]!.comment).toBe(
      "**Total is read before it is set**\n\n`total` is undefined on the first call.",
    )
  })

  it("opens the diff that was reviewed", () => {
    expect(parseReviewFindings(header("## Local Review for **staged changes**"), "p")?.scope).toBe("staged")
    expect(parseReviewFindings(header("## Local Review for **unpushed commits**"), "p")?.scope).toBe("branch")
    const worktree = header("## Local Review for **worktree changes**: `task` -> `origin/main`")
    expect(parseReviewFindings(worktree, "p")).toMatchObject({ scope: "branch" })
    expect(parseReviewFindings(worktree, "p")).not.toHaveProperty("base")
    const branch = header("## Local Review for **branch diff**: `task` -> `origin/release/1.0`")
    expect(parseReviewFindings(branch, "p")).toMatchObject({ scope: "branch", base: "origin/release/1.0" })
  })

  it("never passes on a base that could be read as a git option", () => {
    const branch = header("## Local Review for **branch diff**: `task` -> `--output=x`")
    expect(parseReviewFindings(branch, "p")).toMatchObject({ scope: "branch" })
    expect(parseReviewFindings(branch, "p")).not.toHaveProperty("base")
  })

  it("leaves reviews of a commit or a pull request in the chat", () => {
    expect(parseReviewFindings(header("## Code Review for **commit**: `a1b2c3d`"), "p")).toBeUndefined()
    expect(parseReviewFindings(header("## Code Review for **pull request**: `12`"), "p")).toBeUndefined()
  })

  it("falls back to the table when the details are missing", () => {
    const short = report.slice(0, report.indexOf("### Detailed Findings"))
    expect(parseReviewFindings(short, "p")?.findings).toEqual([
      {
        id: "review:p:1",
        file: "src/price.ts",
        line: 3,
        severity: "critical",
        comment: "**Discount can go below zero**",
      },
      {
        id: "review:p:2",
        file: "src/cart.ts",
        line: 12,
        severity: "warning",
        comment: "**Total is read before it is set**",
      },
    ])
  })

  it("ignores ordinary answers, clean reviews and unsafe paths", () => {
    expect(parseReviewFindings("I changed src/price.ts:3.", "p")).toBeUndefined()
    const quoted = ["```", report.replaceAll("```", ""), "```"].join("\n")
    expect(parseReviewFindings(quoted, "p")).toBeUndefined()
    const clean = "## Local Review for **staged changes**\n\n### Issues Found\nNo issues found.\n"
    expect(parseReviewFindings(clean, "p")).toBeUndefined()
    const outside = "## Local Review for **staged changes**\n\n#### 1. [WARNING] `../x.ts:1`: Outside\n\n**Problem:** x"
    expect(parseReviewFindings(outside, "p")).toBeUndefined()
  })
})

describe("placeFindings", () => {
  const finding = (file: string, line: number): ReviewFinding => ({
    id: `${file}:${line}`,
    file,
    line,
    severity: "warning",
    comment: "**Problem**",
  })
  const diff = (file: string, extra: Partial<WorktreeFileDiff> = {}): WorktreeFileDiff => ({
    file,
    before: "one\ntwo\n",
    after: "one\nTWO\nthree\n",
    additions: 2,
    deletions: 1,
    patch: "@@ -1,2 +1,3 @@\n one\n-two\n+TWO\n+three\n",
    ...extra,
  })

  it("puts a finding on its line, with the line's text", () => {
    const { placed, rest, request } = placeFindings([finding("a.ts", 2)], [diff("a.ts")])
    expect(placed).toEqual([
      {
        id: "a.ts:2",
        file: "a.ts",
        side: "additions",
        line: 2,
        comment: "**Problem**",
        selectedText: "TWO",
        severity: "warning",
      },
    ])
    expect([rest, request]).toEqual([[], []])
  })

  it("loads a file's content first and does not guess before it is there", () => {
    const result = placeFindings([finding("a.ts", 2), finding("a.ts", 3)], [diff("a.ts", { summarized: true })])
    expect(result.placed).toEqual([])
    expect(result.rest).toHaveLength(2)
    expect(result.request).toEqual(["a.ts"])
  })

  it("keeps a finding out of the diff when its file or line is not shown", () => {
    const result = placeFindings([finding("a.ts", 90), finding("gone.ts", 1)], [diff("a.ts")])
    expect(result.placed).toEqual([])
    expect(result.rest.map((item) => item.id)).toEqual(["a.ts:90", "gone.ts:1"])
  })

  it("understands absolute paths, but not one that could mean two files", () => {
    const absolute = placeFindings([finding("C:/work/repo/src/a.ts", 2)], [diff("src/a.ts"), diff("b.ts")])
    expect(absolute.placed.map((item) => item.file)).toEqual(["src/a.ts"])
    const either = placeFindings([finding("a.ts", 2)], [diff("one/a.ts"), diff("two/a.ts")])
    expect(either.placed).toEqual([])
  })

  it("sends a finding to the chat like any other comment", () => {
    const { placed } = placeFindings([finding("a.ts", 2)], [diff("a.ts")])
    const text = formatReviewCommentsMarkdown(placed)
    expect(text).toContain("(line 2):")
    const sent = parseReview({ version: 1, comments: placed }, text)?.comments
    expect(sent).toHaveLength(1)
    expect(sent![0]).toMatchObject({ severity: "warning" })
    const odd = placed.map((item) => ({ ...item, severity: "<b>" }))
    expect(parseReview({ version: 1, comments: odd }, text)?.comments[0]).not.toHaveProperty("severity")
  })
})

describe("opening findings from the chat", () => {
  const message = { type: "openReviewFindings", id: "part", text: report, sessionID: "session" }

  it("reads the report again and passes on the session", () => {
    const opened: unknown[] = []
    const opts = {
      dir: () => "/repo",
      openReviewFindings: (review: unknown, id?: string) => opened.push([review, id]),
    }
    expect(handleEditorAction(message, opts)).toBe(true)
    expect(opened).toEqual([[parseReviewFindings(report, "part"), "session"]])
  })

  it.each([{ text: "no report" }, { text: undefined }, { id: undefined }, { id: "x".repeat(300) }])(
    "ignores %j",
    (bad) => {
      const opened: unknown[] = []
      const opts = { dir: () => "/repo", openReviewFindings: (review: unknown) => opened.push(review) }
      expect(handleEditorAction({ ...message, ...bad } as never, opts)).toBe(true)
      expect(opened).toEqual([])
    },
  )
})

it("shows findings from the chat on their lines", () => fixture("review-findings-render"), 60_000)
it("keeps findings when the branch pull request is found later", () => fixture("diff-viewer-findings"), 60_000)

// kilocode_change - new file (CannonBolt AG-020): the whole Changes view, with the findings of a review
import assert from "node:assert/strict"
import { harness } from "./comment-harness"

const { window, root, wait, mount } = await harness<{ type: string }>()
const posted: Array<{ type: string; [key: string]: unknown }> = []
Object.assign(globalThis, {
  localStorage: window.localStorage,
  matchMedia: window.matchMedia.bind(window),
  acquireVsCodeApi: () => ({
    postMessage: (message: { type: string }) => posted.push(message),
    getState: () => undefined,
    setState: () => undefined,
  }),
})
const { DiffViewerApp } = await import("../../webview-ui/diff-viewer/DiffViewerApp")
const { post } = await import("../../webview-ui/src/utils/webview-message")
const send = async (message: { type: string; [key: string]: unknown }) => {
  post(message)
  await wait()
}

const dispose = mount(() => <DiffViewerApp />)
await wait()
const descriptor = { id: "workspace", type: "workspace", group: "Git", capabilities: { revert: true, comments: true } }
await send({ type: "diffViewer.context", key: "repo" })
await send({ type: "setAvailableSources", descriptors: [descriptor], currentId: "workspace" })
await send({
  type: "diffViewer.diffs",
  diffs: [{ file: "a.ts", before: "", after: "", additions: 1, deletions: 1, summarized: true }],
})
await send({ type: "diffViewer.loading", loading: false })
await send({
  type: "diffViewer.reviewFindings",
  findings: [{ id: "review:part:1", file: "a.ts", line: 2, severity: "critical", comment: "**Breaks the build**" }],
})
const all = () => root.querySelector(".am-review-toolbar-right")?.textContent ?? ""
assert.ok(posted.some((message) => message.type === "diffViewer.requestFile" && message.file === "a.ts"))
assert.doesNotMatch(all(), /Send all to chat/)

await send({
  type: "diffViewer.diffFile",
  file: "a.ts",
  diff: {
    file: "a.ts",
    before: "one\ntwo\n",
    after: "one\nTWO\n",
    patch: "@@ -1,2 +1,2 @@\n one\n-two\n+TWO\n",
    additions: 1,
    deletions: 1,
  },
})
assert.match(all(), /Send all to chat \(1\)/)

// The branch's pull request is found a moment later. The findings stay.
const target = (prNumber: number) => ({
  projectId: "p",
  worktreeId: "diff",
  prNumber,
  prUrl: `https://github.com/example/repo/pull/${prNumber}`,
})
await send({ type: "diffViewer.prComments", comments: [], target: target(1), threads: [] })
assert.match(all(), /Send all to chat \(1\)/, "finding the pull request must not drop the findings")
await send({ type: "diffViewer.prComments", comments: [], target: target(2), threads: [] })
assert.doesNotMatch(all(), /Send all to chat/, "another pull request does clear them, as before")
dispose()
process.exit(0)

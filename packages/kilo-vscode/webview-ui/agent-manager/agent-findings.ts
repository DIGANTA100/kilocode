// kilocode_change - new file (CannonBolt AG-020): a review's findings in the Agent Manager's Changes panel.
import { batch, createEffect, on, onCleanup, type Accessor } from "solid-js"
import type { ReviewFindings } from "../../src/shared/review-findings"
import type { WorktreeFileDiff } from "../src/types/messages"
import type { ReviewComment } from "../diff-viewer/review-comments"
import { createFindingPlacement } from "../diff-viewer/review-findings"
import { SHOW_REVIEW_FINDINGS, type ShowReviewFindings } from "../src/utils/review-findings"
import { sessionTreeContains, sessionWorktree } from "./edit-preview"
import { composeDiffId } from "./diff-scope-state"

interface Options {
  context: Accessor<string | undefined>
  project: Accessor<string | undefined>
  current: Accessor<string | null | undefined>
  sessions: Accessor<Parameters<typeof sessionTreeContains>[2]>
  managed: Accessor<Parameters<typeof sessionWorktree>[2]>
  /** The Changes view that is selected now (`context#scope`). */
  selected: Accessor<string | undefined>
  /** The pull request comment the panel points at; opening one takes over from the findings. */
  remote: Accessor<unknown>
  diffs: (project: string | undefined, id: string) => WorktreeFileDiff[] | undefined
  request: (id: string, file: string) => void
  comments: (id: string) => ReviewComment[]
  setComments: (id: string, comments: ReviewComment[]) => void
  select: (id: string) => void
  selectBase: (branch: string) => void
  show: () => void
  unplaced: (count: number) => void
}

export function createAgentFindings(opts: Options) {
  const placement = createFindingPlacement({
    diffs: (id) => opts.diffs(opts.project(), id),
    request: opts.request,
    comments: opts.comments,
    setComments: opts.setComments,
    unplaced: opts.unplaced,
  })

  const open = (review: ReviewFindings) => {
    const context = opts.context()
    if (!context) return false
    const id = composeDiffId(context, review.scope)
    batch(() => {
      opts.select(id)
      if (review.base) opts.selectBase(review.base)
      opts.show()
    })
    placement.show(id, review.findings)
    return true
  }

  // The chat asks with an event it can take back: a session that belongs to another worktree is not shown
  // here, and the extension opens its changes in a tab instead.
  const handle = (event: Event) => {
    const { review, sessionID: id } = (event as CustomEvent<ShowReviewFindings>).detail
    const current = opts.current()
    if (id && id !== current && (!current || !sessionTreeContains(id, current, opts.sessions()))) return
    const owner = id ? sessionWorktree(id, opts.sessions(), opts.managed()) : undefined
    if (owner && owner !== opts.context()) return
    if (open(review)) event.preventDefault()
  }
  window.addEventListener(SHOW_REVIEW_FINDINGS, handle)
  onCleanup(() => window.removeEventListener(SHOW_REVIEW_FINDINGS, handle))

  // Another project, worktree or scope: the diff that was waited for is not coming.
  createEffect(on([opts.project, opts.selected], () => placement.cancel(), { defer: true }))
  createEffect(on(opts.remote, (value) => value && placement.clearFocus(), { defer: true }))

  return { focus: placement.focus }
}

// kilocode_change - new file (CannonBolt AG-020): Markdown inside an inline comment.
import { getOwner, runWithOwner } from "solid-js"
import { render } from "solid-js/web"
import { PRCommentMarkdown } from "../agent-manager/pr/PRCommentMarkdown"

export type CommentMarkdown = (host: HTMLElement, text: string) => (() => void) | undefined

/** Inline comments are plain DOM nodes the diff places, so their Markdown is mounted under the view's owner. */
export function createCommentMarkdown(): CommentMarkdown {
  const owner = getOwner()
  return (host, text) => {
    const attach = () => render(() => <PRCommentMarkdown text={text} />, host)
    return owner ? runWithOwner(owner, attach) : attach()
  }
}

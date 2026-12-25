// kilocode_change - new file (CannonBolt AG-020)
import type { ReviewFindings } from "../../../src/shared/review-findings"
import type { WebviewMessage } from "../types/messages"

export const SHOW_REVIEW_FINDINGS = "cannonbolt:show-review-findings"

export interface ShowReviewFindings {
  review: ReviewFindings
  sessionID?: string
}

/** Show a report's findings: in the Agent Manager's own Changes panel, or else in a Changes tab. */
export function showReviewFindings(
  post: (message: WebviewMessage) => void,
  report: { id: string; text: string; review: ReviewFindings; sessionID?: string },
) {
  const { id, text, review, sessionID } = report
  const event = new CustomEvent<ShowReviewFindings>(SHOW_REVIEW_FINDINGS, {
    cancelable: true,
    detail: { review, sessionID },
  })
  if (!window.dispatchEvent(event)) return
  post({ type: "openReviewFindings", id, text, sessionID })
}

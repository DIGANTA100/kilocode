// kilocode_change - new file (CannonBolt AG-020): under a review report, a button that shows its findings on
// their lines in the Changes view.
import { For, Show, createMemo, type Component } from "solid-js"
import { Icon } from "@kilocode/kilo-ui/icon"
import type { TextPart } from "@kilocode/sdk/v2"
import { parseReviewFindings, type FindingSeverity } from "../../../../src/shared/review-findings"
import { useLanguage } from "../../context/language"
import { useServer } from "../../context/server"
import { useVSCode } from "../../context/vscode"
import { showReviewFindings } from "../../utils/review-findings"

const ORDER: FindingSeverity[] = ["critical", "warning", "suggestion"]

export const ReviewFindingsBar: Component<{ part: TextPart; done: boolean }> = (props) => {
  const language = useLanguage()
  const server = useServer()
  const vscode = useVSCode()
  // The question about what to fix follows in the same message, so the report's own end counts.
  const review = createMemo(() =>
    props.done || props.part.time?.end ? parseReviewFindings(props.part.text, props.part.id) : undefined,
  )
  const counts = createMemo(() =>
    ORDER.map((severity) => ({
      severity,
      count: review()?.findings.filter((item) => item.severity === severity).length ?? 0,
    })).filter((item) => item.count > 0),
  )
  const name = (severity: FindingSeverity) => {
    if (severity === "critical") return language.t("review.findings.critical")
    if (severity === "warning") return language.t("review.findings.warning")
    return language.t("review.findings.suggestion")
  }

  return (
    <Show when={server.gitInstalled() ? review() : undefined}>
      {(value) => (
        <button
          type="button"
          data-component="review-findings-bar"
          onClick={() =>
            showReviewFindings(vscode.postMessage, {
              id: props.part.id,
              text: props.part.text,
              review: value(),
              sessionID: props.part.sessionID,
            })
          }
        >
          <Icon name="layers" size="small" />
          <span data-slot="review-findings-label">{language.t("review.findings.show")}</span>
          <For each={counts()}>
            {(item) => (
              <span data-slot="review-findings-count" data-severity={item.severity}>
                {name(item.severity)} {item.count}
              </span>
            )}
          </For>
          <span data-slot="review-findings-chevron" aria-hidden="true">
            <Icon name="chevron-right" size="small" />
          </span>
        </button>
      )}
    </Show>
  )
}

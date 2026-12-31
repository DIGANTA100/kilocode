// kilocode_change - new file (CannonBolt IQ-020): one quiet line under an answer that says what really answered.
import { type Component, Show, createMemo, useContext } from "solid-js"
import { Icon } from "@kilocode/kilo-ui/icon"
import { useDisplay } from "../../context/display"
import { useLanguage } from "../../context/language"
import { ProviderContext } from "../../context/provider"
import type { Message, Part } from "../../types/messages"
import { answerDetails, answerLabel, formatElapsed } from "../../utils/answer-details"
import { formatCompactCount } from "../../utils/format"

interface AnswerDetailsProps {
  /** The assistant messages behind one answer: one for each step of the agent. */
  messages: Message[]
  parts: (id: string) => Part[]
}

export const AnswerDetails: Component<AnswerDetailsProps> = (props) => {
  const display = useDisplay()
  const language = useLanguage()
  const providers = useContext(ProviderContext)
  const details = createMemo(() =>
    display.answerDetailsVisible() ? answerDetails(props.messages, props.parts) : undefined,
  )
  const count = (value: number) => value.toLocaleString(language.locale())
  return (
    <Show when={details()}>
      {(found) => {
        const label = () => answerLabel(found().models, providers?.providers()).join(", ")
        const tokens = () => {
          const values = { input: count(found().input), cached: count(found().cached), output: count(found().output) }
          return found().cached > 0
            ? language.t("chat.answerDetails.tokensCached", values)
            : language.t("chat.answerDetails.tokens", values)
        }
        return (
          <div data-component="answer-details">
            <span
              data-slot="answer-details-models"
              title={found()
                .models.map((model) => model.modelID)
                .join(", ")}
            >
              {label()}
            </span>
            <Show when={found().input + found().output > 0}>
              <span data-slot="answer-details-tokens" role="img" aria-label={tokens()} title={tokens()}>
                <Icon name="arrow-up" size="small" />
                {formatCompactCount(found().input)}
                <Icon name="arrow-down-to-line" size="small" />
                {formatCompactCount(found().output)}
              </span>
            </Show>
            <Show when={found().elapsed > 0}>
              <span data-slot="answer-details-time" title={language.t("chat.answerDetails.time")}>
                {formatElapsed(found().elapsed, language.locale())}
              </span>
            </Show>
          </div>
        )
      }}
    </Show>
  )
}

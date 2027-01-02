// kilocode_change - new file (CannonBolt): ways to start, shown while a conversation is empty
import { For, type Component } from "solid-js"
import { Icon } from "@kilocode/kilo-ui/icon"
import { useLanguage } from "../../context/language"
import { FILL_PROMPT, SUGGESTIONS } from "../../utils/prompt-suggestions"

export const PromptSuggestions: Component = () => {
  const language = useLanguage()
  return (
    <div class="prompt-suggestions" role="group" aria-label={language.t("prompt.suggest.label")}>
      <For each={SUGGESTIONS}>
        {(item) => (
          <button
            type="button"
            class="prompt-suggestion"
            onClick={() =>
              window.dispatchEvent(new CustomEvent(FILL_PROMPT, { detail: { text: language.t(item.key) } }))
            }
          >
            <Icon name={item.icon} size="small" />
            <span>{language.t(item.key)}</span>
          </button>
        )}
      </For>
    </div>
  )
}

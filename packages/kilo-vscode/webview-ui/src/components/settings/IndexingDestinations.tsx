// kilocode_change - new file (CannonBolt AG-014): what indexing sends where, shown above its switch.
import { Component, For, Show } from "solid-js"
import { Icon } from "@kilocode/kilo-ui/icon"
import type { IndexingDestinations as Destinations } from "@kilocode/kilo-indexing/destination-types"
import { useLanguage } from "../../context/language"
import { indexingFlow, indexingNotes } from "./indexing-tab-state"

const IndexingDestinations: Component<{ destinations: Destinations }> = (props) => {
  const language = useLanguage()
  return (
    <section
      data-component="indexing-destinations"
      data-search-label={language.t("settings.indexing.sent.title")}
      aria-label={language.t("settings.indexing.sent.title")}
    >
      <div data-slot="title">{language.t("settings.indexing.sent.title")}</div>
      <dl>
        <For each={indexingFlow(props.destinations)}>
          {(row) => (
            <div data-slot="flow" data-reach={row.reach}>
              <dt>{language.t(row.what)}</dt>
              <dd>
                <span data-slot="where">
                  <Icon name={row.reach === "here" ? "check-small" : "warning"} size="small" />
                  {language.t(row.where, { host: row.place })}
                </span>
                <span data-slot="detail">{row.detail}</span>
              </dd>
            </div>
          )}
        </For>
      </dl>
      <ul>
        <For each={indexingNotes(props.destinations)}>{(note) => <li>{language.t(note)}</li>}</For>
      </ul>
      <Show when={props.destinations.agree.length > 0}>
        <p data-slot="agree">
          {language.t("settings.indexing.sent.agree", { hosts: props.destinations.agree.join(", ") })}
        </p>
      </Show>
    </section>
  )
}

export default IndexingDestinations

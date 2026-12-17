// kilocode_change - new file (CannonBolt AG-013): the rule files the agent loads for this project, in the
// Rules subtab. The list comes from the engine (GET /config/rules, "loaded"); Open edits the file.
import { Component, createEffect, createSignal, For, on, onCleanup, Show } from "solid-js"
import { Card } from "@kilocode/kilo-ui/card"
import { Button } from "@kilocode/kilo-ui/button"
import { useConfig } from "../../context/config"
import { useLanguage } from "../../context/language"
import { useVSCode } from "../../context/vscode"
import SettingsRow from "./SettingsRow"
import { ruleRows, type LoadedRule } from "./rules-in-use"

const RulesInUse: Component = () => {
  const vscode = useVSCode()
  const language = useLanguage()
  const { config } = useConfig()
  const [loaded, setLoaded] = createSignal<LoadedRule[] | undefined>()
  const [error, setError] = createSignal<string | undefined>()

  const unsubscribe = vscode.onMessage((message) => {
    if (message.type !== "rulesLoaded") return
    setLoaded(message.loaded)
    setError(message.error)
  })
  onCleanup(unsubscribe)

  // Ask when the subtab opens, and again when the instruction files setting changes.
  createEffect(
    on(
      () => JSON.stringify(config().instructions ?? []),
      () => vscode.postMessage({ type: "requestRules" }),
    ),
  )

  const rows = () => ruleRows(loaded() ?? [])

  return (
    <>
      <h4 style={{ "margin-top": "0", "margin-bottom": "8px" }}>{language.t("settings.agentBehaviour.rulesInUse")}</h4>
      <div
        style={{
          "font-size": "var(--kilo-font-size-12)",
          color: "var(--text-weak-base, var(--vscode-descriptionForeground))",
          "margin-bottom": "8px",
          "line-height": "1.5",
        }}
      >
        {language.t("settings.agentBehaviour.rulesInUse.description")}
      </div>
      <Card data-rules-in-use="">
        <Show when={error()}>
          {(err) => (
            <div style={{ color: "var(--vscode-errorForeground)", "font-size": "var(--kilo-font-size-12)" }}>
              {err()}
            </div>
          )}
        </Show>
        <Show when={loaded() && !error() && rows().length === 0}>
          <div
            style={{
              "font-size": "var(--kilo-font-size-12)",
              color: "var(--text-weak-base, var(--vscode-descriptionForeground))",
            }}
          >
            {language.t("settings.agentBehaviour.rulesInUse.empty")}
          </div>
        </Show>
        <For each={rows()}>
          {(row, index) => (
            <SettingsRow
              title={row.name}
              description={row.folder}
              tag={() => language.t(`settings.agentBehaviour.rulesInUse.${row.scope}`)}
              last={index() === rows().length - 1}
            >
              <Button
                variant="secondary"
                size="small"
                data-rule-path={row.path}
                onClick={() => vscode.postMessage({ type: "openRuleFile", path: row.path })}
              >
                {language.t("settings.agentBehaviour.rulesInUse.open")}
              </Button>
            </SettingsRow>
          )}
        </For>
      </Card>
    </>
  )
}

export default RulesInUse

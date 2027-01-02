import { Component, For, Show, createMemo, createSignal } from "solid-js"
import { Button } from "@kilocode/kilo-ui/button"
import { Card } from "@kilocode/kilo-ui/card"
import { Icon } from "@kilocode/kilo-ui/icon"
import { TextField } from "@kilocode/kilo-ui/text-field"

import { useConfig } from "../../context/config"
import { useLanguage } from "../../context/language"
import { mergeScopedConfig } from "../../utils/config-utils"
import PermissionEditor from "./PermissionEditor"
import { DEFAULT_RULES, ruleset } from "./permission-utils"
import SettingsRow from "./SettingsRow"

const SCOPES = ["all", "project"] as const
type Scope = (typeof SCOPES)[number]

/** CannonBolt AG-025: what happens to a command, strictest first. */
const SAFETY = [
  { id: "never", icon: "circle-ban-sign", title: "settings.autoApprove.safety.never.title" },
  { id: "asks", icon: "warning", title: "settings.autoApprove.safety.asks.title" },
  { id: "rules", icon: "sliders", title: "settings.autoApprove.safety.rules.title" },
] as const

const AutoApproveTab: Component = () => {
  const {
    globalDraft,
    mergedGlobalConfig,
    projectBound,
    projectDraft,
    settings,
    updateGlobalConfig,
    updateProjectConfig,
    updateSetting,
    workspaceConfig,
  } = useConfig()
  const language = useLanguage()

  const [chosen, setChosen] = createSignal<Scope>("all")
  // Without an open project there is nothing to save its rules in.
  const scope = (): Scope => (projectBound() ? chosen() : "all")

  // Each scope shows and changes its own rules. Editing the merged ones would copy a project's rules into
  // the user's file with the next change.
  const all = createMemo(() => mergeScopedConfig(mergedGlobalConfig(), globalDraft()).permission ?? {})
  const project = createMemo(() => mergeScopedConfig(workspaceConfig(), projectDraft()).permission ?? {})
  const permissions = () => (scope() === "project" ? project() : all())
  const rules = createMemo(() => (scope() === "project" ? [...DEFAULT_RULES, ...ruleset(all())] : DEFAULT_RULES))

  const cost = createMemo(() => {
    const value = settings().maxCost
    return typeof value === "number" && Number.isFinite(value) && value > 0 ? Math.ceil(value) : 0
  })

  const updateCost = (value: string) => {
    const trimmed = value.trim()
    if (!trimmed) {
      updateSetting("maxCost", 0)
      return
    }
    if (!/^\d+$/.test(trimmed)) return
    const next = Number(trimmed)
    if (Number.isFinite(next) && next >= 0) updateSetting("maxCost", next)
  }

  const scopeDescription = () =>
    projectBound()
      ? language.t(`settings.autoApprove.scope.${scope()}.description`)
      : language.t("settings.autoApprove.scope.none")

  return (
    <div>
      <Card>
        <SettingsRow
          title={language.t("settings.autoApprove.maxCost.title")}
          description={language.t("settings.autoApprove.maxCost.description")}
          last
        >
          <TextField
            type="number"
            inputMode="numeric"
            min="0"
            step="1"
            value={cost() ? String(cost()) : ""}
            placeholder="5"
            onChange={updateCost}
            hideLabel
            label={language.t("settings.autoApprove.maxCost.title")}
          />
        </SettingsRow>
      </Card>

      <dl data-component="command-safety">
        <For each={SAFETY}>
          {(item) => (
            <div data-slot="command-safety-item" data-kind={item.id} data-search-label={language.t(item.title)}>
              <dt>
                <Icon name={item.icon} size="small" />
                {language.t(item.title)}
              </dt>
              <dd>{language.t(`settings.autoApprove.safety.${item.id}.description`)}</dd>
            </div>
          )}
        </For>
      </dl>

      <Card>
        <SettingsRow title={language.t("settings.autoApprove.scope.title")} description={scopeDescription()} last>
          <div data-component="rule-scope" role="group" aria-label={language.t("settings.autoApprove.scope.title")}>
            <For each={SCOPES}>
              {(item) => (
                <Button
                  variant={scope() === item ? "primary" : "secondary"}
                  size="small"
                  aria-pressed={scope() === item}
                  disabled={item === "project" && !projectBound()}
                  onClick={() => setChosen(item)}
                >
                  {language.t(`settings.autoApprove.scope.${item}`)}
                </Button>
              )}
            </For>
          </div>
        </SettingsRow>
      </Card>

      <div style={{ height: "12px" }} />

      {/* Keyed: a pattern being typed for one scope must not land in the other. */}
      <Show when={scope()} keyed>
        {(current) => (
          <PermissionEditor
            permissions={permissions()}
            rules={rules()}
            description={language.t("settings.autoApprove.description")}
            inherited
            showDefaultLevel
            onChange={(patch) => {
              const update = current === "project" ? updateProjectConfig : updateGlobalConfig
              update({ permission: patch })
            }}
          />
        )}
      </Show>
    </div>
  )
}

export default AutoApproveTab

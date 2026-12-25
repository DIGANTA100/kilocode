/** @jsxImportSource solid-js */
// kilocode_change - new file (CannonBolt SC-009): the switch that keeps secrets out of prompts. Gateway-Lite holds the setting.
import { Icon } from "@kilocode/kilo-ui/icon"
import { Show, createSignal, onMount } from "solid-js"
import type { GatewayClient } from "./gateway-client"
import { Toggle } from "./parts"
import type { PrivacySettings } from "./types"

export function PrivacyCard(props: { client: GatewayClient }) {
  const [on, setOn] = createSignal<boolean>()
  const [saving, setSaving] = createSignal(false)
  const [failed, setFailed] = createSignal("")

  // A gateway from before SC-009 has no switch: the card stays away instead of showing a wrong state.
  onMount(async () => {
    const settings = await props.client.request<PrivacySettings>("privacy.get").catch(() => undefined)
    if (typeof settings?.maskSecrets === "boolean") setOn(settings.maskSecrets)
  })

  const change = async (next: boolean) => {
    const before = on()
    setSaving(true)
    setFailed("")
    // Set at once and taken back on failure: the switch must never show a state that is not in force.
    setOn(next)
    try {
      setOn(
        (await props.client.request<PrivacySettings>("privacy.set", { payload: { maskSecrets: next } })).maskSecrets,
      )
    } catch (error) {
      setOn(before)
      setFailed(error instanceof Error ? error.message : String(error))
    } finally {
      setSaving(false)
    }
  }

  return (
    <Show when={on() !== undefined}>
      <section class="am-cc-card am-cc-privacy">
        <header class="am-cc-card-head">
          <div>
            <h3>Mask secrets in prompts</h3>
            <p>
              {on()
                ? "Keys, tokens, passwords and private keys are replaced by placeholders before a prompt leaves this computer. When the agent uses one in an edit or a command, the real value is put back."
                : "Off: prompts leave this computer as they are, with any key or password the agent has read."}
            </p>
          </div>
          <Toggle checked={on() === true} label="Mask secrets in prompts" disabled={saving()} onChange={change} />
        </header>
        <Show when={failed()}>
          <div class="am-cc-notice am-cc-notice-bad" role="alert">
            <Icon name="warning" size="small" />
            <span>The setting was not changed. {failed()}</span>
          </div>
        </Show>
      </section>
    </Show>
  )
}

/** @jsxImportSource solid-js */
// kilocode_change - new file (CannonBolt IQ-018): strict mode, "only the exact model I pick". Gateway-Lite holds the setting.
import { Icon } from "@kilocode/kilo-ui/icon"
import { Show, createSignal, onMount } from "solid-js"
import type { GatewayClient } from "./gateway-client"
import { STRICT_EVENT } from "./open"
import { Toggle } from "./parts"
import type { StrictSettings } from "./types"

export function StrictCard(props: { client: GatewayClient; onChange?: (on: boolean) => void }) {
  const [on, setOn] = createSignal<boolean>()
  const [saving, setSaving] = createSignal(false)
  const [failed, setFailed] = createSignal("")
  const show = (next: boolean) => {
    setOn(next)
    props.onChange?.(next)
  }

  // A gateway from before IQ-018 has no switch: the card stays away instead of showing a wrong state.
  onMount(async () => {
    const settings = await props.client.request<StrictSettings>("strict.get").catch(() => undefined)
    if (typeof settings?.strictModel === "boolean") show(settings.strictModel)
  })

  const change = async (next: boolean) => {
    const before = on() === true
    setSaving(true)
    setFailed("")
    // Set at once and taken back on failure: the switch must never show a state that is not in force.
    show(next)
    try {
      show((await props.client.request<StrictSettings>("strict.set", { payload: { strictModel: next } })).strictModel)
      // The composer's model menu is in this page too.
      window.dispatchEvent(new CustomEvent(STRICT_EVENT))
    } catch (error) {
      show(before)
      setFailed(error instanceof Error ? error.message : String(error))
    } finally {
      setSaving(false)
    }
  }

  return (
    <Show when={on() !== undefined}>
      <section class="am-cc-card am-cc-strict">
        <header class="am-cc-card-head">
          <div>
            <h3>Strict mode</h3>
            <p>
              {on()
                ? "On: a message goes only to the exact model you pick, and you see that provider's own error if it fails. Combos and Auto are not used."
                : "Off: combos and Auto may answer with another model when one fails. Turn it on to use only the exact model you pick."}
            </p>
          </div>
          <Toggle checked={on() === true} label="Strict mode" disabled={saving()} onChange={change} />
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

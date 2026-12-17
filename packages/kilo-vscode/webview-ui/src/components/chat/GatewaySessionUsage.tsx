// kilocode_change - new file (CannonBolt AG-017): the session's totals from Gateway-Lite's usage ledger
import type { Component } from "solid-js"
import { For, Show, createEffect, createSignal, on, onCleanup } from "solid-js"
import { useVSCode } from "../../context/vscode"
import { useLanguage } from "../../context/language"
import { createGatewayClient } from "../../../agent-manager/control-center/gateway-client"
import { gatewayUsageLines, hasGatewayUsage, type GatewayTaskUsage } from "../../context/gateway-task-usage"

interface GatewaySessionUsageProps {
  /** The session and its subagents: each sends its own id as X-CB-Task. */
  ids: string[]
  /** Gateway-Lite steps so far; the totals are read again when it grows. */
  steps: number
}

/**
 * Mounted only while the usage detail is open, so it asks Gateway-Lite only when someone looks.
 * It shows nothing unless Gateway-Lite served the session: a session on another provider never
 * reaches it, and when Gateway-Lite cannot be asked, the last totals it gave stay.
 */
export const GatewaySessionUsage: Component<GatewaySessionUsageProps> = (props) => {
  const vscode = useVSCode()
  const language = useLanguage()
  const client = createGatewayClient(
    {
      postMessage: (message) => vscode.postMessage(message),
      onMessage: (handler) =>
        vscode.onMessage((message) => handler(message as { type: string; [key: string]: unknown })),
    },
    "gw-task",
  )
  onCleanup(() => client.dispose())
  const [usage, setUsage] = createSignal<GatewayTaskUsage>()
  let asked = 0

  createEffect(
    on(
      () => [props.ids.join(","), props.steps] as const,
      ([ids]) => {
        if (!ids) return
        const turn = ++asked
        client
          .request<GatewayTaskUsage>("usage.task", { payload: { ids: ids.split(",") }, timeoutMs: 15_000 })
          .then((result) => {
            if (turn === asked) setUsage(result)
          })
          .catch(() => undefined)
      },
    ),
  )

  const count = (value: number) => value.toLocaleString(language.locale())

  return (
    <Show when={hasGatewayUsage(usage()) && usage()}>
      {(current) => {
        const lines = () => gatewayUsageLines(current(), count)
        return (
          <section class="task-header-usage-provider" data-slot="gateway-session-usage">
            <h4>Gateway-Lite</h4>
            <div class="task-header-usage-meta">{lines().requests}</div>
            <div class="task-header-usage-meta">{lines().tokens}</div>
            <For each={lines().models}>
              {(model) => (
                <div class="task-header-usage-meta" title={model.id}>
                  {model.id} · {model.served}
                </div>
              )}
            </For>
            <For each={lines().notes}>{(note) => <div class="task-header-usage-meta">{note}</div>}</For>
          </section>
        )
      }}
    </Show>
  )
}

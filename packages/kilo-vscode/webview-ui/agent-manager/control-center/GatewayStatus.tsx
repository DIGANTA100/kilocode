/**
 * Sidebar footer row: whether Gateway-Lite answers and how many providers are connected.
 * Opens the Control Center on Providers. Checks on open, on window focus and every 30 seconds.
 */
import { createMemo, createSignal, onCleanup, onMount, type Component } from "solid-js"
import { Icon } from "@kilocode/kilo-ui/icon"
import { useVSCode } from "../../src/context/vscode"
import { createGatewayClient } from "./gateway-client"
import { gatewayStatus } from "./format"
import { openControlCenter, PROVIDERS_CHANGED_EVENT } from "./open" // kilocode_change (CannonBolt PV-021)
import type { GatewayProvider } from "./types"

export const GatewayStatus: Component = () => {
  const vscode = useVSCode()
  const client = createGatewayClient(
    {
      postMessage: (message) => vscode.postMessage(message),
      onMessage: (handler) =>
        vscode.onMessage((message) => handler(message as { type: string; [key: string]: unknown })),
    },
    "gw-status",
  )
  const [providers, setProviders] = createSignal<GatewayProvider[]>()
  const [failed, setFailed] = createSignal(false)
  let busy = false
  // Gateway-Lite starts with CannonBolt, so a failure right after launch is often just early:
  // ask again after 3, 6 and 12 seconds before falling back to the regular 30-second check.
  let retry: ReturnType<typeof setTimeout> | undefined
  let attempts = 0

  const check = async () => {
    if (busy) return
    busy = true
    try {
      setProviders(await client.request<GatewayProvider[]>("providers.list", { timeoutMs: 20_000 }))
      setFailed(false)
      attempts = 0
    } catch {
      setFailed(true)
      if (!retry && attempts < 3) {
        retry = setTimeout(
          () => {
            retry = undefined
            void check()
          },
          3_000 * 2 ** attempts,
        )
        attempts += 1
      }
    } finally {
      busy = false
    }
  }
  const status = createMemo(() => gatewayStatus(providers(), failed()))

  onMount(() => {
    void check()
    const timer = setInterval(() => void check(), 30_000)
    const onFocus = () => void check()
    window.addEventListener("focus", onFocus)
    window.addEventListener(PROVIDERS_CHANGED_EVENT, onFocus) // kilocode_change (CannonBolt PV-021)
    onCleanup(() => {
      clearInterval(timer)
      window.removeEventListener("focus", onFocus)
      window.removeEventListener(PROVIDERS_CHANGED_EVENT, onFocus) // kilocode_change (CannonBolt PV-021)
    })
  })
  onCleanup(() => {
    clearTimeout(retry)
    client.dispose()
  })

  return (
    <button
      type="button"
      class="am-gateway-status"
      data-state={status().state}
      title="Open the Control Center: providers, combos and usage"
      onClick={() => openControlCenter("providers")}
    >
      <span class="am-gateway-status-light" aria-hidden="true" />
      <span class="am-gateway-status-text">
        <strong>Gateway-Lite</strong>
        <small>{status().text}</small>
      </span>
      <Icon name="chevron-right" size="small" />
    </button>
  )
}

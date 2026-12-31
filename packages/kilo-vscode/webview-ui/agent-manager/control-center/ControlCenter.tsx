/** @jsxImportSource solid-js */
/**
 * Control Center: one place for everything Gateway-Lite does for agents. Providers
 * hold the accounts and models, Combos chain them into dependable routes, and Usage
 * shows what every request cost and how it was served.
 */
import { For, Match, Show, Switch, createMemo, createSignal, onCleanup, onMount, type Component } from "solid-js"
import { Icon } from "@kilocode/kilo-ui/icon"
import { useVSCode } from "../../src/context/vscode"
import { ProvidersModal } from "../ProvidersModal"
import { CombosPanel } from "./CombosPanel"
import { UsagePanel } from "./UsagePanel"
import { SettingsFileDialog } from "./SettingsFileDialog" // kilocode_change (CannonBolt GW-038)
import { createGatewayClient } from "./gateway-client"
import { connectedAccounts } from "./combo-draft"
import { PanelHeader } from "./parts"
import type { ControlCenterTab } from "./open"
import type { Combo, GatewayProvider } from "./types"

const nav: Array<{ id: ControlCenterTab; label: string; hint: string; icon: string }> = [
  { id: "providers", label: "Providers", hint: "Accounts and models", icon: "providers" },
  { id: "combos", label: "Combos", hint: "Routing chains", icon: "layers" },
  { id: "usage", label: "Usage", hint: "Requests and tokens", icon: "gauge" },
]

export const ControlCenter: Component<{ tab: ControlCenterTab; onTab: (tab: ControlCenterTab) => void; onClose: () => void }> = (props) => {
  const vscode = useVSCode()
  const client = createGatewayClient(
    {
      postMessage: (message) => vscode.postMessage(message),
      onMessage: (handler) => vscode.onMessage((message) => handler(message as { type: string; [key: string]: unknown })),
    },
    "cc",
  )
  const [providers, setProviders] = createSignal<GatewayProvider[]>([])
  const [combos, setCombos] = createSignal<Combo[]>([])
  const [online, setOnline] = createSignal<boolean>()
  // kilocode_change start (CannonBolt GW-038): the settings file; an import shows the open tab anew
  const [settingsOpen, setSettingsOpen] = createSignal(false)
  const [imports, setImports] = createSignal(1)
  // kilocode_change end
  let dialog: HTMLElement | undefined

  const loadProviders = async () => {
    try {
      setProviders(await client.request<GatewayProvider[]>("providers.list"))
      setOnline(true)
    } catch {
      setOnline(false)
    }
  }
  const loadCombos = async () => {
    try {
      setCombos(await client.request<Combo[]>("combos.list"))
    } catch {
      // The Combos panel reports its own failures; the rail only loses its count.
    }
  }

  const connected = createMemo(() => providers().reduce((sum, provider) => sum + connectedAccounts(provider).length, 0))
  const badge = (tab: ControlCenterTab) => {
    if (tab === "providers") return connected() ? String(connected()) : ""
    if (tab === "combos") return combos().length ? String(combos().filter((combo) => combo.enabled !== false).length) : ""
    return ""
  }

  const onKey = (event: KeyboardEvent) => {
    if (event.key !== "Escape" || event.defaultPrevented) return
    // Let an open menu or field inside the providers tab close first.
    if (event.target instanceof Element && event.target.closest("select")) return
    props.onClose()
  }
  onMount(() => {
    window.addEventListener("keydown", onKey)
    dialog?.focus()
    void loadProviders()
    void loadCombos()
  })
  onCleanup(() => {
    window.removeEventListener("keydown", onKey)
    client.dispose()
  })

  const select = (tab: ControlCenterTab) => {
    if (tab === props.tab) return
    props.onTab(tab)
    // Providers may have changed in the other tab; the counts follow.
    void loadProviders()
    void loadCombos()
  }

  // kilocode_change start (CannonBolt GW-038)
  const imported = () => {
    setImports((count) => count + 1)
    void loadProviders()
    void loadCombos()
  }
  // kilocode_change end

  return (
    <div class="am-cc-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) props.onClose() }}>
      <section ref={dialog} class="am-cc" role="dialog" aria-modal="true" aria-label="Control Center" tabIndex={-1}>
        <nav class="am-cc-rail" aria-label="Control Center sections">
          <div class="am-cc-brand">
            <span class="am-cc-brand-mark"><Icon name="circuit-board" size="small" /></span>
            <div>
              <strong>Control Center</strong>
              <span>Gateway-Lite routing</span>
            </div>
          </div>
          <div class="am-cc-nav" role="tablist" aria-orientation="vertical">
            <For each={nav}>
              {(item) => (
                <button
                  type="button"
                  role="tab"
                  aria-selected={props.tab === item.id}
                  classList={{ "am-cc-nav-item": true, "am-cc-nav-on": props.tab === item.id }}
                  onClick={() => select(item.id)}
                >
                  <span class="am-cc-nav-icon"><Icon name={item.icon as "layers"} size="small" /></span>
                  <span class="am-cc-nav-text">
                    <strong>{item.label}</strong>
                    <small>{item.hint}</small>
                  </span>
                  <Show when={badge(item.id)}><span class="am-cc-nav-badge">{badge(item.id)}</span></Show>
                </button>
              )}
            </For>
          </div>
          <div class="am-cc-rail-foot">
            {/* kilocode_change start (CannonBolt GW-038) */}
            <button
              type="button"
              class="am-cc-settings-open"
              title="Back up or restore settings"
              aria-label="Back up or restore settings"
              onClick={() => setSettingsOpen(true)}
            >
              <Icon name="arrow-down-to-line" size="small" />
              <span>Back up or restore</span>
            </button>
            {/* kilocode_change end */}
            <span
              class="am-cc-status"
              classList={{ "am-cc-status-on": online() === true, "am-cc-status-off": online() === false }}
              title={online() === false ? "Gateway-Lite did not answer. It starts with CannonBolt." : "Gateway-Lite is answering on this machine."}
            >
              <span class="am-cc-status-light" aria-hidden="true" />
              {online() === undefined ? "Connecting…" : online() ? "Gateway online" : "Gateway offline"}
            </span>
            <span class="am-cc-kbd-hint"><kbd>Esc</kbd> to close</span>
          </div>
        </nav>
        <div class="am-cc-main">
          {/* kilocode_change (CannonBolt GW-038): keyed, so an import mounts the open tab again */}
          <Show when={imports()} keyed>
          <Switch>
            <Match when={props.tab === "providers"}>
              <div class="am-cc-panel am-cc-panel-providers">
                <PanelHeader title="Providers" summary="Connect accounts, test models and choose which ones agents may use. Credentials stay inside Gateway-Lite." />
                <ProvidersModal embedded onClose={props.onClose} />
              </div>
            </Match>
            <Match when={props.tab === "combos"}>
              <CombosPanel client={client} providers={providers()} reloadProviders={loadProviders} onCombos={setCombos} openProviders={() => select("providers")} />
            </Match>
            <Match when={props.tab === "usage"}>
              <UsagePanel client={client} combos={combos()} providers={providers()} />
            </Match>
          </Switch>
          </Show>
        </div>
        {/* kilocode_change start (CannonBolt GW-038) */}
        <Show when={settingsOpen()}>
          <SettingsFileDialog
            client={client}
            onImported={imported}
            openProviders={() => {
              setSettingsOpen(false)
              select("providers")
            }}
            onClose={() => setSettingsOpen(false)}
          />
        </Show>
        {/* kilocode_change end */}
        <button type="button" class="am-cc-icon-btn am-cc-close" aria-label="Close Control Center" title="Close (Esc)" onClick={props.onClose}>
          <Icon name="close" size="small" />
        </button>
      </section>
    </div>
  )
}

/** Separate opt-in Gateway-Lite model picker; the native Kilo selector stays intact. */
import { For, Show, createSignal, onCleanup, onMount, type Component } from "solid-js"
import { useSession } from "../../context/session"
import { useVSCode } from "../../context/vscode"
import { gatewayAgentModelOptions, isGatewayAgentSelection } from "../../../../src/shared/provider-models"

type ProviderModel = { id: string; name?: string; verified?: boolean; agentEnabled?: boolean; visible?: boolean; chatEligible?: boolean }
type ProviderEntry = { id: string; friendlyName: string; accounts: Array<{ id: string; enabled: boolean; hasKey: boolean }>; models: ProviderModel[] }

export const ProviderModelsSelector: Component<{ sessionID?: string; blocked?: boolean }> = (props) => {
  const session = useSession()
  const vscode = useVSCode()
  const [providers, setProviders] = createSignal<ProviderEntry[]>([])
  const [open, setOpen] = createSignal(false)
  const [busy, setBusy] = createSignal(false)
  const [registering, setRegistering] = createSignal(false)
  const [registerError, setRegisterError] = createSignal("")
  const requestId = `agent-models-list-${Math.random().toString(36).slice(2)}`
  let selectionRequestId = ""
  let pendingSelection: { modelID: string; name: string } | undefined
  const load = () => {
    setBusy(true)
    vscode.postMessage({ type: "gateway.request", id: requestId, action: "providers.list" })
  }
  const unsubscribe = vscode.onMessage((message) => {
    if (message.type === "providerModelRegistered" && message.requestId === selectionRequestId) {
      setRegistering(false)
      if (message.ok && pendingSelection) {
        session.selectModel("cannonbolt", pendingSelection.modelID, props.sessionID)
        setOpen(false)
        setRegisterError("")
      } else setRegisterError(message.error ?? "The selected provider model could not be loaded.")
      pendingSelection = undefined
      return
    }
    if (message.type !== "gateway.result") return
    if (message.id !== requestId) return
    setBusy(false)
    if (message.ok && Array.isArray(message.data)) setProviders(message.data as ProviderEntry[])
  })
  const keydown = (event: KeyboardEvent) => { if (event.key === "Escape") setOpen(false) }
  onMount(() => { load(); window.addEventListener("focus", load); window.addEventListener("keydown", keydown) })
  onCleanup(() => { unsubscribe(); window.removeEventListener("focus", load); window.removeEventListener("keydown", keydown) })

  const selected = () => session.selected(props.sessionID)
  const active = () => isGatewayAgentSelection(selected())
  const rows = () => gatewayAgentModelOptions(providers())
  const chosen = () => rows().find((item) => isGatewayAgentSelection(selected(), item.selection.modelID))
  const chooseModel = (item: ReturnType<typeof rows>[number]) => {
    if (registering()) return
    pendingSelection = { modelID: item.selection.modelID, name: item.model.name ?? item.model.id }
    selectionRequestId = `provider-model-register-${Math.random().toString(36).slice(2)}`
    setRegisterError("")
    setRegistering(true)
    vscode.postMessage({ type: "registerProviderModel", requestId: selectionRequestId, providerID: item.selection.providerID, gatewayProviderID: item.providerId, modelID: item.selection.modelID, name: pendingSelection.name })
  }

  return <div classList={{ "provider-model-selector": true, "is-active": active() }}>
    <button class="provider-model-trigger" data-slot="popover-trigger" type="button" disabled={props.blocked} aria-expanded={open()} aria-haspopup="listbox" onClick={() => { if (!open()) load(); setOpen(!open()) }}>
      <span class="provider-model-trigger-mark">◈</span>
      <span>{chosen() ? `${chosen()!.providerName} · ${chosen()!.model.name ?? chosen()!.model.id.replace(/^(?:models\/)+/, "")}` : active() ? "Provider model" : "Providers"}</span>
      <span class="provider-model-trigger-chevron">⌃</span>
    </button>
    <Show when={open()}>
      <div class="provider-model-popover" role="listbox" aria-label="Provider Models">
        <header><strong>Provider Models</strong><button type="button" aria-label="Refresh provider models" onClick={load}>↻</button></header>
        <Show when={!busy() && rows().length > 0} fallback={<p class="provider-model-empty">{busy() ? "Loading tested models…" : "Test a model and add it to Agent in Providers."}</p>}>
          <For each={[...new Set(rows().map((item) => item.providerId))]}>{(providerId) => <section>
            <h4>{rows().find((item) => item.providerId === providerId)?.providerName} <span>{rows().find((item) => item.providerId === providerId)?.connectedAccounts} connected</span></h4>
            <For each={rows().filter((item) => item.providerId === providerId)}>{(item) => {
              const modelId = item.selection.modelID
              const isSelected = () => isGatewayAgentSelection(selected(), modelId)
              return <button type="button" role="option" disabled={registering()} aria-selected={isSelected()} classList={{ "provider-model-option": true, selected: isSelected() }} onClick={() => chooseModel(item)}>
                <span class="provider-model-check">✓</span><span class="provider-model-option-name">{item.model.name ?? item.model.id}</span><small>Verified</small>
              </button>
            }}</For>
          </section>}</For>
        </Show>
        <Show when={registering()}><p class="provider-model-empty" role="status">Loading model into Agent…</p></Show>
        <Show when={registerError()}><p class="provider-model-error" role="alert">{registerError()}</p></Show>
      </div>
    </Show>
  </div>
}

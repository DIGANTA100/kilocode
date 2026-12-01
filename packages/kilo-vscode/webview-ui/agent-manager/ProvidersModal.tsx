/** @jsxImportSource solid-js */

import { For, Show, createMemo, createSignal, onCleanup, onMount, type Component } from "solid-js"
import { useVSCode } from "../src/context/vscode"

type Account = {
  id: string
  label: string
  identifier?: string
  enabled: boolean
  priority: number
  hasKey: boolean
  state?: string
  cooldownSecondsLeft?: number
  lastError?: string
  quota?: { remaining?: number; limit?: number }
}
type Model = { id: string; name?: string; visible?: boolean; custom?: boolean; free?: boolean; vision?: boolean; reasoning?: boolean; verified?: boolean; verification?: string; agentEnabled?: boolean; chatEligible?: boolean; capabilities?: string[]; verifiedAccountIds?: string[] }
type Provider = {
  id: string
  friendlyName: string
  enabled: boolean
  capabilities?: string[]
  limitScope?: string
  limits?: { scope?: string }
  accountStrategy?: string
  retryDelaySeconds?: number
  accounts: Account[]
  models: Model[]
  liveModelCount?: number
  riskClass?: string
}
type GatewayAction = "providers.list" | "provider.patch" | "provider.test" | "provider.testAll" | "provider.refreshModels" | "account.add" | "account.patch" | "account.remove" | "account.reorder" | "account.test" | "account.testAll" | "models.patch" | "models.add" | "models.remove" | "models.testAll"
type GatewayResult = { type: "gateway.result"; id: string; ok: boolean; data?: unknown; error?: string }
type Filter = "all" | "active" | "error" | "banned" | "exhausted"
const filters: Array<[Filter, string]> = [["all", "All"], ["active", "Active"], ["error", "Error"], ["banned", "Banned"], ["exhausted", "Credits exhausted"]]
const testStatusText = (result: { category?: string; status?: number; error?: string; message?: string } | undefined) => {
  if (result?.error) return result.error
  switch (result?.category) {
    case "working": return "Connected · Working"
    case "quota": return "Quota limited · 429/402"
    case "auth": return "Authentication failed · Check the credential"
    case "unreachable": return "Could not reach provider"
    default: return result?.status ? `Provider returned HTTP ${result.status}${result.message ? ` · ${result.message.slice(0, 180)}` : ""}` : "Test completed"
  }
}
const testStatusTone = (result: { category?: string; status?: number; error?: string } | undefined) => result?.category === "working" || result?.category === "quota" || result?.category === "auth" || result?.category === "error" || result?.category === "unreachable" || Boolean(result?.status || result?.error) ? "failed" : "neutral"
type ModelTestResult = { ok?: boolean; category?: string; status?: number; error?: string; message?: string; accountIds?: string[] }
const modelTestDisplay = (result?: ModelTestResult, provider?: Provider) => ({
  text: result?.ok ? `✓ Working${result.accountIds?.length ? ` · ${result.accountIds.map((id) => provider?.accounts.find((account) => account.id === id)?.label ?? id).join(", ")}` : ""}` : testStatusText(result),
  ok: result?.ok === true,
  neutral: !result?.ok && testStatusTone(result) === "neutral",
})

export const ProvidersModal: Component<{ onClose: () => void }> = (props) => {
  const vscode = useVSCode()
  const [providers, setProviders] = createSignal<Provider[]>([])
  const [selectedId, setSelectedId] = createSignal<string>()
  const [search, setSearch] = createSignal("")
  const [filter, setFilter] = createSignal<Filter>("all")
  const [modelFilter, setModelFilter] = createSignal("all")
  const [accountForm, setAccountForm] = createSignal(false)
  const [label, setLabel] = createSignal("")
  const [identifier, setIdentifier] = createSignal("")
  const [secret, setSecret] = createSignal("")
  const [priority, setPriority] = createSignal("")
  const [customModel, setCustomModel] = createSignal("")
  const [displayName, setDisplayName] = createSignal("")
  const [notice, setNotice] = createSignal("")
  const [busy, setBusy] = createSignal(false)
  const [testResults, setTestResults] = createSignal<Record<string, { text: string; ok: boolean; neutral?: boolean }>>({})
  const [testingModels, setTestingModels] = createSignal<Record<string, boolean>>({})
  const [batchState, setBatchState] = createSignal<{ running: boolean; total: number; done: number }>({ running: false, total: 0, done: 0 })
  const pending = new Map<string, { action: GatewayAction; providerId?: string; accountId?: string; payload?: Record<string, unknown>; resolve: (result: GatewayResult) => void }>()
  const selected = createMemo(() => providers().find((provider) => provider.id === selectedId()))

  const request = (action: GatewayAction, providerId?: string, accountId?: string, payload?: Record<string, unknown>) => new Promise<GatewayResult>((resolve) => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
    pending.set(id, { action, providerId, accountId, payload, resolve })
    setBusy(true)
    vscode.postMessage({ type: "gateway.request", id, action, providerId, accountId, payload })
  })
  const refresh = () => request("providers.list")
  const handleTestResult = (result: GatewayResult, action: GatewayAction, providerId?: string, accountId?: string, payload?: Record<string, unknown>) => {
    if (!action.includes("test")) return
    const value = result.data as ModelTestResult | undefined
    const statusText = testStatusText(value)
    if (action === "account.test" && accountId) {
      setTestResults((current) => ({ ...current, [`${providerId}:${accountId}`]: { text: statusText, ok: value?.ok === true } }))
      setNotice(statusText)
      refresh()
      return
    }
    if (action === "provider.test" && typeof payload?.modelId === "string" && providerId) {
      const currentProvider = providers().find((provider) => provider.id === providerId)
      setTestResults((current) => ({ ...current, [`${providerId}:model:${payload.modelId}`]: modelTestDisplay(value, currentProvider) }))
      setNotice(statusText)
      refresh()
      return
    }
    if (action === "models.testAll" && providerId && Array.isArray(result.data)) {
      const updates: Record<string, { text: string; ok: boolean; neutral?: boolean }> = {}
      for (const item of result.data as Array<{ modelId: string; result?: ModelTestResult }>) {
        updates[`${providerId}:model:${item.modelId}`] = modelTestDisplay(item.result, providers().find((provider) => provider.id === providerId))
      }
      setTestResults((current) => ({ ...current, ...updates }))
      setNotice("Model tests completed.")
      refresh()
      return
    }
    setNotice(statusText)
  }
  const unsubscribe = vscode.onMessage((message) => {
    if (message.type !== "gateway.result") return
    const result = message as GatewayResult
    const requestInfo = pending.get(result.id)
    if (!requestInfo) return
    const { action, providerId, accountId, payload, resolve } = requestInfo
    pending.delete(result.id)
    setBusy(pending.size > 0)
    resolve(result)
    if (!result.ok) { setNotice(result.error ?? "The request could not be completed."); return }
    if (action === "providers.list" && Array.isArray(result.data)) {
      setProviders(result.data as Provider[])
      setNotice("")
    } else if (["account.add", "account.patch", "account.remove", "account.reorder", "provider.patch", "provider.refreshModels", "models.patch", "models.add", "models.remove"].includes(action)) {
      setNotice("Changes saved.")
      refresh()
    } else handleTestResult(result, action, providerId, accountId, payload)
  })
  const onEscape = (event: KeyboardEvent) => { if (event.key === "Escape") props.onClose() }
  onMount(() => { window.addEventListener("keydown", onEscape); refresh() })
  onCleanup(() => { window.removeEventListener("keydown", onEscape); unsubscribe(); pending.clear() })

  const connectedCount = () => providers().reduce((sum, provider) => sum + provider.accounts.filter((account) => account.hasKey).length, 0)
  const visibleProviders = () => providers().filter((provider) => `${provider.friendlyName} ${provider.id}`.toLowerCase().includes(search().toLowerCase()))
  const accountMatches = (account: Account) => {
    const state = account.state ?? "connected"
    const matchesFilter = filter() === "all" || (filter() === "active" && account.enabled && account.hasKey && state !== "cooling") || (filter() === "error" && state === "error") || (filter() === "banned" && /banned/i.test(account.lastError ?? "")) || (filter() === "exhausted" && state === "cooling")
    return matchesFilter && `${account.label} ${account.id} ${account.identifier ?? ""}`.toLowerCase().includes(search().toLowerCase())
  }
  const visibleModels = () => (selected()?.models ?? []).filter((model) => `${model.id} ${model.name ?? ""}`.toLowerCase().includes(search().toLowerCase()) && (modelFilter() === "all" || (modelFilter() === "visible" && model.visible !== false) || (modelFilter() === "hidden" && model.visible === false) || (modelFilter() === "free" && model.free)))
  const verifiedAccountLabels = (provider: Provider, model: Model) => (model.verifiedAccountIds ?? []).map((id) => provider.accounts.find((account) => account.id === id)?.label ?? id).join(", ")
  const modelTestKey = (providerId: string, modelId: string) => `${providerId}:${modelId}`
  const testModel = async (provider: Provider, modelId: string) => {
    const key = modelTestKey(provider.id, modelId)
    if (testingModels()[key]) return
    setTestingModels((current) => ({ ...current, [key]: true }))
    try { await request("provider.test", provider.id, undefined, { modelId }) }
    finally { setTestingModels((current) => ({ ...current, [key]: false })) }
  }
  const testAllModels = async (provider: Provider) => {
    const models = provider.models.filter((model) => model.chatEligible !== false)
    if (!models.length || batchState().running) return
    let cursor = 0
    setBatchState({ running: true, total: models.length, done: 0 })
    const worker = async () => {
      while (cursor < models.length) {
        const model = models[cursor++]!
        const key = modelTestKey(provider.id, model.id)
        setTestingModels((current) => ({ ...current, [key]: true }))
        try { await request("provider.test", provider.id, undefined, { modelId: model.id }) }
        finally {
          setTestingModels((current) => ({ ...current, [key]: false }))
          setBatchState((current) => ({ ...current, done: current.done + 1 }))
        }
        if (cursor < models.length) await new Promise((resolve) => setTimeout(resolve, 140))
      }
    }
    try { await Promise.all(Array.from({ length: Math.min(2, models.length) }, worker)) }
    finally { setBatchState((current) => ({ ...current, running: false })) }
  }
  const saveAccount = () => {
    const provider = selected()
    if (!provider || !label().trim() || !secret().trim()) { setNotice("Enter an account label and credential to continue."); return }
    request("account.add", provider.id, undefined, { label: label().trim(), identifier: identifier().trim(), key: secret(), priority: Number(priority()) || provider.accounts.length })
    setSecret(""); setLabel(""); setIdentifier(""); setPriority(""); setAccountForm(false)
  }
  const reorder = (accountId: string, direction: -1 | 1) => {
    const provider = selected()
    if (!provider) return
    const ordered = [...provider.accounts].sort((a, b) => a.priority - b.priority)
    const index = ordered.findIndex((account) => account.id === accountId)
    const target = ordered[index + direction]
    if (!target) return
    ;[ordered[index], ordered[index + direction]] = [ordered[index + direction]!, ordered[index]!]
    request("account.reorder", provider.id, undefined, { ids: ordered.map((account) => account.id) })
  }

  return (
    <div class="am-providers-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) props.onClose() }}>
      <section class="am-providers-dialog" role="dialog" aria-modal="true" aria-labelledby="am-providers-title">
        <header class="am-providers-header">
          <div><h1 id="am-providers-title">Providers</h1><p>Manage provider access, account routing, and models.</p></div>
          <button class="am-providers-close" aria-label="Close providers" title="Close" onClick={props.onClose}>×</button>
        </header>
        <div class="am-providers-body">
          <Show when={notice()}><div class="am-providers-notice" role="status">{notice()}</div></Show>
          <Show when={selected()} fallback={<>
            <div class="am-providers-content"><div class="am-providers-grid-head"><div><span>{connectedCount()} connected account{connectedCount() === 1 ? "" : "s"}</span><p>Credentials are held by Gateway-Lite and excluded from metadata files.</p></div><div class="am-providers-actions"><button onClick={refresh} disabled={busy()}>↻ Refresh</button><button class="primary" onClick={() => request("provider.testAll")}>▷ Test all</button></div></div><div class="am-providers-search"><input aria-label="Search providers" value={search()} onInput={(event) => setSearch(event.currentTarget.value)} placeholder="Search providers"/></div><Show when={providers().length} fallback={<div class="am-providers-loading"><strong>Loading providers</strong><span>Connecting to Gateway-Lite…</span><button onClick={refresh}>Retry</button></div>}><div class="am-providers-grid"><For each={visibleProviders()}>{(provider) => <article class="am-providers-provider" onClick={() => { setSelectedId(provider.id); setNotice(""); }}><div class="am-providers-provider-head"><div class="am-providers-icon">{provider.friendlyName.slice(0, 1).toUpperCase()}</div><div><strong>{provider.friendlyName}</strong><span>{provider.limits?.scope ?? provider.limitScope ?? "unknown"} limit scope</span></div><button class="am-providers-toggle" aria-label={`${provider.enabled ? "Disable" : "Enable"} ${provider.friendlyName}`} aria-pressed={provider.enabled} onClick={(event) => { event.stopPropagation(); request("provider.patch", provider.id, undefined, { enabled: !provider.enabled }) }}><i classList={{ on: provider.enabled }}/></button></div><div class="am-providers-capabilities"><For each={provider.capabilities?.length ? provider.capabilities : ["Chat"]}>{(capability) => <span>{capability}</span>}</For></div><div class="am-providers-card-foot"><span>{provider.accounts.filter((account) => account.enabled && account.hasKey).length ? `${provider.accounts.filter((account) => account.enabled && account.hasKey).length} Connected` : "No connections"}</span><button onClick={(event) => { event.stopPropagation(); request("provider.test", provider.id) }}>▷ Test</button></div></article>}</For></div></Show></div>

          </>}>
            {(providerAccessor) => {
              const provider = providerAccessor()
              const ordered = () => [...provider.accounts].sort((a, b) => a.priority - b.priority)
              return (
<div class="am-providers-content">
              <button class="am-providers-back" onClick={() => { setSelectedId(undefined); setSearch(""); setFilter("all") }}>← All providers</button>
              <div class="am-providers-detail-head"><div class="am-providers-icon">{provider.friendlyName.slice(0, 1).toUpperCase()}</div><div><span class="am-providers-eyebrow">PROVIDER</span><h2>{provider.friendlyName}</h2><p>{provider.accounts.filter((account) => account.hasKey).length} connected account{provider.accounts.filter((account) => account.hasKey).length === 1 ? "" : "s"} · {provider.limits?.scope ?? provider.limitScope ?? "unknown"} limits</p></div><div class="am-providers-actions"><button disabled={busy()} onClick={() => request("provider.refreshModels", provider.id)}>↻ Refresh models</button></div></div>
              <section class="am-providers-card am-providers-retry"><div><strong>Retry delay</strong><span>Provider Retry-After values take precedence over this delay.</span></div><select value={provider.retryDelaySeconds ?? 60} onChange={(event) => request("provider.patch", provider.id, undefined, { retryDelaySeconds: Number(event.currentTarget.value) })}><option value="15">15 seconds</option><option value="30">30 seconds</option><option value="60">1 minute</option><option value="120">2 minutes</option><option value="300">5 minutes</option></select></section>
              <section class="am-providers-card"><div class="am-providers-section-heading"><div><h3>Multi-account routing</h3><p>Choose how Gateway-Lite selects an eligible credential.</p></div></div><label class="am-providers-strategy"><span>Account strategy</span><select value={provider.accountStrategy ?? "quota-aware"} onChange={(event) => request("provider.patch", provider.id, undefined, { accountStrategy: event.currentTarget.value })}><option value="quota-aware">Quota-aware</option><option value="round-robin">Round-robin</option><option value="least-used">Least-used</option><option value="sticky">Sticky session</option><option value="inherit">Inherit global default</option></select></label>
                <div class="am-providers-section-heading am-providers-section-toolbar"><div><h3>Connections</h3><p>{provider.accounts.length} saved account{provider.accounts.length === 1 ? "" : "s"}</p></div><div class="am-providers-actions"><button onClick={() => request("account.testAll", provider.id)}>▷ Test all</button><button onClick={() => request("account.reorder", provider.id, undefined, { ids: ordered().reverse().map((account) => account.id) })}>↕ Reorder</button><button class="primary" onClick={() => setAccountForm(!accountForm())}>＋ Add account</button></div></div>
                <div class="am-providers-filters"><input aria-label="Search accounts" value={search()} onInput={(event) => setSearch(event.currentTarget.value)} placeholder="Search accounts"/><For each={filters}>{([key, title]) => <button classList={{ selected: filter() === key }} onClick={() => setFilter(key)}>{title}</button>}</For></div>
                <Show when={accountForm()}><div class="am-providers-add-form"><strong>Add provider account</strong><p>Credentials go to Gateway-Lite and are excluded from metadata files.</p><div class="am-providers-form-grid"><label>Account label<input value={label()} onInput={(event) => setLabel(event.currentTarget.value)} placeholder="Work account"/></label><label>Identifier (optional)<input value={identifier()} onInput={(event) => setIdentifier(event.currentTarget.value)} placeholder="name@example.com"/></label><label>API key / credential<input type="password" autocomplete="new-password" value={secret()} onInput={(event) => setSecret(event.currentTarget.value)} placeholder="Paste credential"/></label><label>Priority<input inputmode="numeric" value={priority()} onInput={(event) => setPriority(event.currentTarget.value)} placeholder={`${provider.accounts.length}`}/></label></div><div class="am-providers-actions"><button onClick={() => { setAccountForm(false); setSecret("") }}>Cancel</button><button class="primary" onClick={saveAccount}>Save connection</button></div></div></Show>
                <div class="am-providers-account-list"><For each={provider.accounts.filter(accountMatches)}>{(account, index) => <div class="am-providers-account"><div class="am-providers-order"><button aria-label="Move account up" onClick={() => reorder(account.id, -1)}>⌃</button><button aria-label="Move account down" onClick={() => reorder(account.id, 1)}>⌄</button></div><i classList={{ ready: account.hasKey, error: account.state === "error", cooling: account.state === "cooling" }}/><div class="am-providers-account-label"><strong>{account.label}</strong><span>{account.identifier ?? `${account.id.slice(0, 5)}••••`} · Priority {account.priority}</span></div><span class="am-providers-status">{account.state === "cooling" ? `Cooling · ${account.cooldownSecondsLeft ?? 0}s` : account.hasKey ? "Connected" : "Needs key"}</span><Show when={account.quota?.remaining !== undefined}><span class="am-providers-quota">{account.quota?.remaining}{account.quota?.limit ? ` / ${account.quota.limit}` : ""} remaining</span></Show><Show when={testResults()[`${provider.id}:${account.id}`]}>{(test) => <span classList={{ "am-providers-status": true, "am-providers-test-ok": test().ok, "am-providers-test-error": !test().ok }}>{test().text}</span>}</Show><button class="am-providers-toggle" aria-label={`${account.enabled ? "Disable" : "Enable"} ${account.label}`} aria-pressed={account.enabled} onClick={() => request("account.patch", provider.id, account.id, { enabled: !account.enabled })}><i classList={{ on: account.enabled }}/></button><button aria-label={`Test ${account.label}`} onClick={() => request("account.test", provider.id, account.id)}>▷ Test</button><button class="danger" aria-label={`Remove ${account.label}`} onClick={() => { if (window.confirm(`Remove ${account.label}?`)) request("account.remove", provider.id, account.id) }}>×</button></div>}</For><Show when={!provider.accounts.filter(accountMatches).length}><div class="am-providers-empty-small">No accounts match this filter.</div></Show></div>
              </section>
              <section class="am-providers-card"><div class="am-providers-section-heading am-providers-section-toolbar"><div><h3>Available models</h3><p>{provider.models.length} available · {provider.liveModelCount ?? 0} discovered from connected credentials</p></div><div class="am-providers-actions"><button disabled={batchState().running} onClick={() => void testAllModels(provider)}><Show when={batchState().running}><span class="am-providers-spinner" aria-hidden="true"/>Testing {batchState().done}/{batchState().total}…</Show><Show when={!batchState().running}>▷ Test models</Show></button><button onClick={() => request("models.patch", provider.id, undefined, { visibility: false })}>Hide all</button></div></div><div class="am-providers-filters"><input aria-label="Filter models" value={search()} onInput={(event) => setSearch(event.currentTarget.value)} placeholder="Filter models"/><For each={[["all", "All"], ["visible", "Visible only"], ["hidden", "Hidden only"], ["free", "Free only"]]}>{([key, title]) => <button classList={{ selected: modelFilter() === key }} onClick={() => setModelFilter(key)}>{title}</button>}</For></div><div class="am-providers-model-grid"><For each={visibleModels()}>{(model) => <article><strong title={model.id}>{model.name ?? model.id}</strong><code>{model.id}</code><For each={model.capabilities?.length ? model.capabilities : [model.chatEligible === false ? "Non-chat" : model.custom ? "Custom" : model.free ? "Free" : "Model"]}>{(capability) => <span class="am-providers-model-capability">{capability}</span>}</For><Show when={model.verified}><span class="am-providers-model-verified">✓ Working{model.verifiedAccountIds?.length ? ` · ${verifiedAccountLabels(provider, model)}` : ""}</span></Show><Show when={model.verification && model.verification !== "working"}><span class="am-providers-model-failed">{model.verification === "quota" ? "Quota limited" : model.verification === "auth" ? "Auth error" : "Test failed"}</span></Show><Show when={testResults()[`${provider.id}:model:${model.id}`]}>{(test) => <span classList={{ "am-providers-model-verified": test().ok, "am-providers-model-failed": !test().ok && !test().neutral, "am-providers-model-neutral": !test().ok && test().neutral }}>{test().text}</span>}</Show><div><button disabled={testingModels()[modelTestKey(provider.id, model.id)]} aria-label={`Test ${model.id}`} onClick={() => void testModel(provider, model.id)}><Show when={testingModels()[modelTestKey(provider.id, model.id)]}><span class="am-providers-spinner" aria-hidden="true"/>Testing…</Show><Show when={!testingModels()[modelTestKey(provider.id, model.id)]}>▷ Test</Show></button><button classList={{ "am-providers-agent-enabled": model.agentEnabled }} disabled={!model.verified || model.chatEligible === false} title={model.chatEligible === false ? "This model does not support Agent chat." : undefined} aria-label={`${model.agentEnabled ? "Remove from" : "Add to"} Agent ${model.id}`} onClick={() => request("models.patch", provider.id, undefined, { modelId: model.id, agentEnabled: !model.agentEnabled })}>{model.agentEnabled ? "Shown in Agent" : "Add to Agent"}</button><button aria-label={`${model.visible === false ? "Show" : "Hide"} ${model.id}`} onClick={() => request("models.patch", provider.id, undefined, { modelId: model.id, visible: model.visible === false })}>{model.visible === false ? "◌" : "◉"}</button><Show when={model.custom}><button aria-label={`Remove ${model.id}`} onClick={() => request("models.remove", provider.id, undefined, { modelId: model.id })}>×</button></Show></div></article>}</For><Show when={!visibleModels().length}><div class="am-providers-empty-small">No models are listed yet. Add a provider credential and refresh models, or add a custom model ID below.</div></Show></div><div class="am-providers-custom"><div><strong>Custom models</strong><p>Add a model ID that is not included in the upstream list.</p></div><label>Model ID<input value={customModel()} onInput={(event) => setCustomModel(event.currentTarget.value)} placeholder="e.g. gpt-4.1-mini"/></label><label>Display name<input value={displayName()} onInput={(event) => setDisplayName(event.currentTarget.value)} placeholder="Optional"/></label><button class="primary" onClick={() => { if (!customModel().trim()) return; request("models.add", provider.id, undefined, { id: customModel().trim(), name: displayName().trim() }); setCustomModel(""); setDisplayName("") }}>＋ Add model</button></div></section>
            </div>

              )
            }}
          </Show>
        </div>
      </section>
    </div>
  )
}

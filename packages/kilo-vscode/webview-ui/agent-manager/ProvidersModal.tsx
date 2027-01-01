/** @jsxImportSource solid-js */

import { For, Match, Show, Switch, createEffect, createMemo, createSignal, on, onCleanup, onMount, untrack, type Component } from "solid-js" // kilocode_change (CannonBolt PV-014): on, untrack; (UX-010): Match, Switch
import { EmptyState } from "./control-center/parts" // kilocode_change (CannonBolt UX-010)
import { friendlyGatewayError } from "./control-center/gateway-client" // kilocode_change (CannonBolt UX-010)
import { providerListView } from "./provider-list-view" // kilocode_change (CannonBolt UX-010)
import { UptimeCard, UptimeLine, createProviderUptime } from "./ProviderUptime" // kilocode_change (CannonBolt GW-035)
import { modelFacts, notAnsweringText, NOTHING_FOUND, runtimeSummary, type LocalDetection, type LocalRuntime } from "./local-runtimes" // kilocode_change (CannonBolt PV-020)
import { useVSCode } from "../src/context/vscode"
import { CodexConnect } from "./codex-connect" // kilocode_change (CannonBolt PV-033)
import { needsReconnect, reconnectTarget, signInRequest, type ReconnectTarget } from "./reconnect" // kilocode_change (CannonBolt PV-021)
import { PROVIDERS_CHANGED_EVENT } from "./control-center/open" // kilocode_change (CannonBolt PV-021)
import { accountsAdded, accountsWithKey, answeredInAgent, connectedSince, connectGuide, countText, keyFormProblem, methodText, modelsToAdd, stepLabels, testableModels, WIZARD_STEPS, wizardResultText, wizardTestModels, type WizardStep } from "./connect-wizard" // kilocode_change (CannonBolt PV-014)
import { attentionText, accountMatchesFilter, accountQuotaLabel, accountStatus, CODEX_WINDOWS, codexWindowLabel, breakerNotice, modelLockLabel, modelLockTitle, type AccountQuota, type AttentionReason, type ModelLock, type ProviderBreaker } from "./provider-health"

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
  quota?: AccountQuota
  quotaByModel?: Record<string, number>
  /** GW-015: when each Codex window comes back (ISO time), by window name. */
  quotaResets?: Record<string, string>
  tier?: string
  usageWindow?: string
  /** GW-042: why the account waits for you, and the models locked on it. */
  waitsForUser?: AttentionReason
  lockedModels?: ModelLock[]
  /** PV-021: a CodeBuddy account that holds an API key, not a sign-in. */
  apiKey?: boolean // kilocode_change (CannonBolt PV-021)
}
type Model = { id: string; name?: string; sizeBytes?: number; contextTokens?: number; visible?: boolean; custom?: boolean; free?: boolean; vision?: boolean; reasoning?: boolean; verified?: boolean; verification?: string; agentEnabled?: boolean; chatEligible?: boolean; capabilities?: string[]; verifiedAccountIds?: string[] }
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
  // kilocode_change start (CannonBolt PV-014): how Gateway-Lite reaches it, for the connect wizard
  type?: string
  authStyle?: string
  baseUrl?: string
  // kilocode_change end
  /** GW-042: the provider's breaker, and the models locked on its own key. */
  breaker?: ProviderBreaker
  lockedModels?: ModelLock[]
}
type GatewayAction = "local.detect" | "local.connect" | "providers.list" | "provider.patch" | "provider.test" | "provider.testAll" | "provider.refreshModels" | "account.add" | "account.patch" | "account.remove" | "account.reorder" | "account.test" | "account.testAll" | "models.patch" | "models.add" | "models.remove" | "models.testAll" | "grok.device.start" | "grok.device.poll" | "grok.browser.start" | "grok.browser.poll" | "grok.browser.exchange" | "grok.browser.open" | "grok.auth.discover" | "account.sync" | "antigravity.oauth.start" | "antigravity.oauth.poll" | "antigravity.oauth.exchange" | "codex.oauth.start" | "codex.oauth.poll" | "codex.oauth.exchange" | "codex.oauth.cancel" | "codex.auth.discover" | "copilot.oauth.start" | "copilot.oauth.poll" | "cursor.oauth.start" | "cursor.oauth.open" | "cursor.oauth.poll" | "cursor.oauth.import" | "codebuddy.oauth.start" | "codebuddy.oauth.poll"
type GatewayResult = { type: "gateway.result"; id: string; ok: boolean; data?: unknown; error?: string; errorCode?: string }
type Filter = "all" | "active" | "error" | "banned" | "exhausted"
const filters: Array<[Filter, string]> = [["all", "All"], ["active", "Active"], ["error", "Error"], ["banned", "Banned"], ["exhausted", "Credits exhausted"]]
type TestTextResult = { category?: string; status?: number; error?: string; message?: string }
/** One readable line from a provider's message: JSON and HTML bodies are dropped, never shown. */
const plainReason = (message?: string) => {
  const text = (message ?? "").replace(/\s+/g, " ").trim()
  if (!text || /^[[{<]/.test(text)) return ""
  return ` · ${text.length > 160 ? `${text.slice(0, 159)}…` : text}`
}
const authTestText = (result: TestTextResult) => /missing required scope:\s*api:access/i.test(result.message ?? "")
  ? "xAI requires api:access. Click Reconnect for this account and approve the requested permission."
  : `Sign-in failed${plainReason(result.message) || " · Check or reconnect this credential"}`
const fixedTestText: Record<string, string> = { working: "Connected · Working", quota: "Out of credits or quota for now", rate_limited: "Busy or rate limited · try again in a moment", unreachable: "Could not reach provider" }
const testStatusText = (result: TestTextResult | undefined) => {
  if (result?.error) return result.error
  if (result?.category === "auth") return authTestText(result)
  if (result?.category === "unreachable") return `${fixedTestText.unreachable}${plainReason(result.message)}`
  if (result?.category && fixedTestText[result.category]) return fixedTestText[result.category]
  if (!result?.status) return "Test completed"
  return result.status >= 500
    ? `The provider had a problem · try again later${plainReason(result.message)}`
    : `The provider refused the test${plainReason(result.message)}`
}
const failedTestCategories = new Set(["working", "quota", "auth", "error", "unreachable"])
const testStatusTone = (result: { category?: string; status?: number; error?: string } | undefined) => {
  if (result?.category === "rate_limited") return "neutral"
  if (failedTestCategories.has(result?.category ?? "") || result?.status || result?.error) return "failed"
  return "neutral"
}
const savedVerificationText = (verification?: string) => verification === "quota" ? "Quota exhausted" : verification === "rate_limited" ? "Rate/capacity limited · retry later" : verification === "auth" ? "Auth error" : "Test failed"
const savedVerificationClasses = (verification?: string) => ({ "am-providers-model-failed": verification !== "rate_limited", "am-providers-model-neutral": verification === "rate_limited" })
type ModelTestResult = { ok?: boolean; category?: string; status?: number; error?: string; message?: string; accountIds?: string[] }
type DeviceSession = { sessionId: string; userCode?: string; verificationUrl: string; expiresIn: number; interval: number; flow: "device" | "browser" }
type AntigravitySession = { sessionId: string; authorizationUrl: string; expiresIn: number; interval: number }
type CodexOAuthSession = { sessionId: string; authorizationUrl: string; expiresIn: number; redirectUri: string }
type CopilotOAuthSession = { sessionId: string; userCode: string; verificationUrl: string; expiresIn: number; interval: number }
type CursorOAuthSession = { sessionId: string; loginUrl: string; expiresIn: number; opened?: boolean }
type CodeBuddyOAuthSession = { sessionId: string; userCode: string; verificationUrl: string; expiresIn: number; interval: number; opened?: boolean }
const maskedIdentifier = (value: string) => value.includes("@") ? value.replace(/^(.).+(@.*)$/, "$1••••$2") : value.length > 10 ? `${value.slice(0, 5)}••••${value.slice(-4)}` : value
/** How a provider applies its rate and quota limits, in words rather than the registry key. */
const limitScopeLabel = (scope?: string) =>
  scope === "account" ? "Limits per account" : scope === "global" ? "Limits shared by all accounts" : "Limits not published"
const accountTierLabel = (tier?: string) => tier ? ({ free: "Free", plus: "Plus", pro: "Pro" }[tier.toLowerCase()] ?? tier) : ""
const accountPlanLabel = (provider: Provider, account: Account) => provider.id === "codebuddy-intl" ? account.tier : accountTierLabel(account.tier)
const cursorQuotaPills = (provider: Provider, account: Account) => provider.id === "cursor" && account.quotaByModel
  ? Object.entries(account.quotaByModel).map(([metric, used]) => <span class="am-providers-quota">{metric} {used}% used</span>)
  : null
const supportsAccountSync = (providerId: string) => ["antigravity", "github-copilot", "cursor"].includes(providerId)
const modelTestDisplay = (result?: ModelTestResult, provider?: Provider) => ({
  text: result?.ok ? `✓ Working${result.accountIds?.length ? ` · ${result.accountIds.map((id) => provider?.accounts.find((account) => account.id === id)?.label ?? id).join(", ")}` : ""}` : provider?.id === "openai-codex" ? "Test completed" : testStatusText(result),
  ok: result?.ok === true,
  accounts: result?.accountIds, // kilocode_change (CannonBolt GW-038): the accounts that answered
  neutral: !result?.ok && (provider?.id === "openai-codex" || testStatusTone(result) === "neutral"),
})

export const ProvidersModal: Component<{ onClose: () => void; embedded?: boolean }> = (props) => {
  const vscode = useVSCode()
  const [providers, setProviders] = createSignal<Provider[]>([])
  const [selectedId, setSelectedId] = createSignal<string>()
  const [search, setSearch] = createSignal("")
  // kilocode_change start (CannonBolt UX-010): whether the provider list arrived, and why not
  const [listLoaded, setListLoaded] = createSignal(false)
  const [loadError, setLoadError] = createSignal("")
  // kilocode_change end
  const [filter, setFilter] = createSignal<Filter>("all")
  const [modelFilter, setModelFilter] = createSignal("all")
  const [accountForm, setAccountForm] = createSignal(false)
  const [grokConnect, setGrokConnect] = createSignal(false)
  const [antigravitySession, setAntigravitySession] = createSignal<AntigravitySession>()
  const [antigravityWait, setAntigravityWait] = createSignal(false)
  const [antigravityCallback, setAntigravityCallback] = createSignal("")
  const [codexConnect, setCodexConnect] = createSignal(false)
  const [codexSession, setCodexSession] = createSignal<CodexOAuthSession>()
  const [codexCallback, setCodexCallback] = createSignal("")
  const [codexAuthJson, setCodexAuthJson] = createSignal("")
  const [codexTab, setCodexTab] = createSignal<"browser" | "import">("browser")
  const [codexWait, setCodexWait] = createSignal(false)
  const [copilotConnect, setCopilotConnect] = createSignal(false)
  const [copilotSession, setCopilotSession] = createSignal<CopilotOAuthSession>()
  const [copilotWait, setCopilotWait] = createSignal(false)
  const [copilotRemaining, setCopilotRemaining] = createSignal(0)
  const [cursorConnect, setCursorConnect] = createSignal(false)
  const [codebuddyConnect, setCodebuddyConnect] = createSignal(false)
  const [codebuddySession, setCodebuddySession] = createSignal<CodeBuddyOAuthSession>()
  const [codebuddyWait, setCodebuddyWait] = createSignal(false)
  const [codebuddyRemaining, setCodebuddyRemaining] = createSignal(0)
  const [cursorSession, setCursorSession] = createSignal<CursorOAuthSession>()
  const [cursorWait, setCursorWait] = createSignal(false)
  const [cursorTab, setCursorTab] = createSignal<"login" | "import">("login")
  const [cursorToken, setCursorToken] = createSignal("")
  const [cursorLabel, setCursorLabel] = createSignal("")
  const [grokTab, setGrokTab] = createSignal<"device" | "browser" | "import">("device")
  const [deviceSession, setDeviceSession] = createSignal<DeviceSession>()
  // kilocode_change (CannonBolt PV-021): the account being reconnected; a sign-in that finishes goes into it
  const [reconnect, setReconnect] = createSignal<ReconnectTarget>()
  // A sign-in that failed only because its callback port was busy can be started again from the notice.
  const [retrySignIn, setRetrySignIn] = createSignal<() => void>()
  const [deviceWait, setDeviceWait] = createSignal(false)
  const [deviceRemaining, setDeviceRemaining] = createSignal(0)
  const [deviceDeadline, setDeviceDeadline] = createSignal(0)
  const [authJson, setAuthJson] = createSignal("")
  const [browserCode, setBrowserCode] = createSignal("")
  const [label, setLabel] = createSignal("")
  const [identifier, setIdentifier] = createSignal("")
  const [secret, setSecret] = createSignal("")
  const [priority, setPriority] = createSignal("")
  const [customModel, setCustomModel] = createSignal("")
  const [displayName, setDisplayName] = createSignal("")
  const [notice, setNotice] = createSignal("")
  const [busy, setBusy] = createSignal(false)
  const [testResults, setTestResults] = createSignal<Record<string, { text: string; ok: boolean; neutral?: boolean; accounts?: string[] }>>({})
  const [testingModels, setTestingModels] = createSignal<Record<string, boolean>>({})
  const [batchState, setBatchState] = createSignal<{ running: boolean; total: number; done: number }>({ running: false, total: 0, done: 0 })
  // kilocode_change start (CannonBolt PV-014): the connect wizard: its step, the keyed accounts before it, what it tested and added
  type Wizard = { providerId: string; step: WizardStep; accountsBefore: number; keysBefore: string[]; tested: string[]; testing: boolean; skip: Record<string, boolean>; added?: number }
  const [wizard, setWizard] = createSignal<Wizard>()
  // kilocode_change end
  // kilocode_change start (CannonBolt PV-020): the local runtimes Gateway-Lite found on this PC
  const [localFound, setLocalFound] = createSignal<LocalDetection>()
  const [localError, setLocalError] = createSignal("")
  const [localLooking, setLocalLooking] = createSignal(false)
  const [localConnecting, setLocalConnecting] = createSignal<string>()
  // kilocode_change end
  const pending = new Map<string, { action: GatewayAction; providerId?: string; accountId?: string; payload?: Record<string, unknown>; resolve: (result: GatewayResult) => void }>()
  const selected = createMemo(() => providers().find((provider) => provider.id === selectedId()))
  // kilocode_change start (CannonBolt GW-035): each provider's last 24 hours, asked again with every new list
  const uptime = createProviderUptime(vscode)
  createEffect(on(providers, uptime.relist, { defer: true }))
  const uptimeOf = (provider: Provider) => ({ report: uptime.report(), uptime: uptime.report()?.providers[provider.id], breaker: uptime.breakerOf(provider) })
  // kilocode_change end

  const request = (action: GatewayAction, providerId?: string, accountId?: string, payload?: Record<string, unknown>) => new Promise<GatewayResult>((resolve) => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
    pending.set(id, { action, providerId, accountId, payload, resolve })
    setBusy(true)
    vscode.postMessage({ type: "gateway.request", id, action, providerId, accountId, payload })
  })
  const refresh = () => request("providers.list")
  // kilocode_change (CannonBolt): "Try again" also starts a Gateway-Lite that failed to start (core src/gateway.js)
  const retryList = () => request("providers.list", undefined, undefined, { retry: true })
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
  const handleAuthStart = (action: GatewayAction, result: GatewayResult) => {
    const value = result.data as DeviceSession & { authorizationUrl?: string }
    const browser = action === "grok.browser.start"
    const session: DeviceSession = browser
      ? { ...value, flow: "browser", verificationUrl: value.authorizationUrl ?? "" }
      : { ...value, flow: "device" }
    setDeviceSession(session)
    setDeviceRemaining(session.expiresIn)
    setDeviceDeadline(Date.now() + session.expiresIn * 1000)
    setDeviceWait(true)
    setBrowserCode("")
    setNotice(browser ? "Browser login opened. Complete sign-in there, then paste xAI’s code here if it asks you to return a code to Grok Build." : "Waiting for authorization…")
    if (browser) void request("grok.browser.open", "grok-build", undefined, { url: session.verificationUrl })
  }
  // kilocode_change start (CannonBolt PV-021): a finished sign-in is a new account, or goes into the one being
  // reconnected; then this says how it went and answers undefined.
  const saveSignIn = async (providerId: string, signIn: { key: string; identifier?: string }, fresh: Record<string, unknown>) => {
    const target = reconnect()
    const save = signInRequest(target, providerId, signIn, fresh)
    const saved = await request(save.action, providerId, save.accountId, save.payload)
    if (!target || !save.accountId) return saved
    if (providerId === "openai-codex") codexFlow.done()
    closeSignIns()
    setReconnect(undefined)
    if (saved.ok) { setAuthJson(""); setCodexAuthJson(""); setCursorToken(""); setCursorLabel(""); await refresh() }
    setNotice(saved.ok ? `Reconnected ${target.name}.` : (saved.error ?? `${target.name} could not be reconnected.`))
    return undefined
  }
  // kilocode_change end
  const saveAuthorizedAccount = async (result: GatewayResult) => {
    const value = result.data as { credential?: string; email?: string; identifier?: string; label?: string; accountId?: string }
    if (!value.credential) return
    setDeviceWait(false)
    const provider = providers().find((item) => item.id === "grok-build")
    const identifier = value.identifier ?? value.email ?? value.accountId ?? ""
    // kilocode_change (CannonBolt PV-021)
    const saved = await saveSignIn("grok-build", { key: value.credential, identifier }, { label: identifier ? maskedIdentifier(identifier) : `Grok Build account ${(provider?.accounts.length ?? 0) + 1}`, priority: provider?.accounts.length ?? 0 })
    if (!saved) return
    if (saved.ok) { setGrokConnect(false); setDeviceSession(undefined); refresh() }
    else setNotice(saved.error ?? "Grok Build credentials could not be saved.")
  }
  const handleAuthPoll = (result: GatewayResult) => {
    const value = result.data as { pending?: boolean; interval?: number; authorized?: boolean; credential?: string; email?: string; accountId?: string }
    if (value.pending) {
      if (value.interval && deviceSession()) setDeviceSession({ ...deviceSession()!, interval: value.interval })
    } else if (value.authorized) void saveAuthorizedAccount(result)
  }
  const handleGrokResult = (action: GatewayAction, result: GatewayResult) => {
    if (action === "grok.device.start" || action === "grok.browser.start") handleAuthStart(action, result)
    else if (action === "grok.device.poll" || action === "grok.browser.poll" || action === "grok.browser.exchange") handleAuthPoll(result)
    else if (action === "grok.auth.discover") {
      const found = result.data as { credential?: string }
      if (found.credential) setAuthJson(found.credential)
    } else if (action === "account.sync") {
      setNotice((result.data as { available?: boolean })?.available === false ? "Quota unavailable. The account remains connected." : "Quota and credentials synced.")
      refresh()
    }
  }
  const saveAntigravityAccount = async (value: { credential: string; identifier?: string; email?: string; accountId?: string }) => {
    const provider = providers().find((item) => item.id === "antigravity")
    // kilocode_change start (CannonBolt PV-021): Gateway-Lite names the Google account in "identifier"
    const identifier = value.identifier ?? value.email ?? value.accountId ?? ""
    const saved = await saveSignIn("antigravity", { key: value.credential, identifier }, {
      label: identifier ? maskedIdentifier(identifier) : `Antigravity account ${(provider?.accounts.length ?? 0) + 1}`,
      priority: provider?.accounts.length ?? 0,
    })
    if (!saved) return
    // kilocode_change end
    if (saved.ok) {
      setAntigravityWait(false)
      setAntigravitySession(undefined)
      refresh()
    } else setNotice(saved.error ?? "Antigravity credentials could not be saved.")
  }
  const handleAntigravityResult = (action: GatewayAction, result: GatewayResult) => {
    if (action === "antigravity.oauth.start") {
      setAntigravitySession(result.data as AntigravitySession)
      setAntigravityWait(true)
      setAntigravityCallback("")
      return true
    }
    if (action === "antigravity.oauth.poll" || action === "antigravity.oauth.exchange") {
      const value = result.data as { authorized?: boolean; credential?: string; identifier?: string; email?: string; accountId?: string }
      if (value?.authorized && value.credential) void saveAntigravityAccount({ ...value, credential: value.credential })
      return true
    }
    return false
  }
  const saveCodexAccount = async (value: { credential?: string; email?: string; identifier?: string; tier?: string }) => {
    if (!value.credential) return
    const provider = providers().find((item) => item.id === "openai-codex")
    const identifier = value.identifier ?? value.email ?? ""
    // kilocode_change (CannonBolt PV-021)
    const saved = await saveSignIn("openai-codex", { key: value.credential, identifier }, { label: identifier ? maskedIdentifier(identifier) : `OpenAI Codex account ${(provider?.accounts.length ?? 0) + 1}`, priority: provider?.accounts.length ?? 0 })
    if (!saved) return
    if (saved.ok) { codexFlow.done(); setCodexWait(false); setCodexConnect(false); setCodexSession(undefined); setCodexAuthJson(""); refresh() }
    else setNotice(saved.error ?? "OpenAI Codex credentials could not be saved.")
  }
  const saveCodeBuddyAccount = async (value: { credential?: string; label?: string; identifier?: string; tier?: string }) => {
    if (!value.credential) return
    const provider = providers().find((item) => item.id === "codebuddy-intl")
    // kilocode_change (CannonBolt PV-021)
    const saved = await saveSignIn("codebuddy-intl", { key: value.credential, identifier: value.identifier }, { label: value.label || `OAuth Account ${(provider?.accounts.length ?? 0) + 1}`, priority: provider?.accounts.length ?? 0, tier: value.tier || "Free Plan Subscription" })
    if (!saved) return
    if (saved.ok) { setCodebuddyWait(false); setCodebuddyConnect(false); setCodebuddySession(undefined); await refresh(); setNotice("CodeBuddy Intl account connected.") }
    else setNotice(saved.error ?? "CodeBuddy Intl account could not be saved.")
  }
  const saveCursorAccount = async (value: { credential?: string; identifier?: string; label?: string }) => {
    if (!value.credential) return
    const provider = providers().find((item) => item.id === "cursor")
    const identifier = value.identifier ?? ""
    // kilocode_change (CannonBolt PV-021)
    const saved = await saveSignIn("cursor", { key: value.credential, identifier }, {
      label: cursorLabel().trim() || value.label || (identifier ? maskedIdentifier(identifier) : `Cursor account ${(provider?.accounts.length ?? 0) + 1}`),
      priority: provider?.accounts.length ?? 0,
    })
    if (!saved) return
    if (saved.ok) {
      setCursorWait(false); setCursorConnect(false); setCursorSession(undefined); setCursorToken(""); setCursorLabel("");
      refresh()
      setNotice("Cursor account connected. No API key was used.")
    } else setNotice(saved.error ?? "Cursor account could not be saved.")
  }
  const handleCursorResult = (action: GatewayAction, result: GatewayResult) => {
    if (action === "cursor.oauth.start") {
      const session = result.data as CursorOAuthSession
      setCursorSession(session); setCursorWait(true)
      setNotice("Approve the Cursor CLI sign-in in your browser. No API key is required.")
      return true
    }
    if (action === "cursor.oauth.open") { setNotice("Cursor sign-in page opened. Approve the request in your browser."); return true }
    if (action === "cursor.oauth.poll") {
      const value = result.data as { pending?: boolean; credential?: string; identifier?: string; label?: string }
      if (value.credential) { setCursorWait(false); void saveCursorAccount(value) }
      return true
    }
    if (action === "cursor.oauth.import") {
      void saveCursorAccount(result.data as { credential?: string; identifier?: string; label?: string })
      return true
    }
    return false
  }
  const handleCodeBuddyResult = (action: GatewayAction, result: GatewayResult) => {
    if (action === "codebuddy.oauth.start") {
      const session = result.data as CodeBuddyOAuthSession
      setCodebuddySession(session); setCodebuddyWait(true); setCodebuddyRemaining(session.expiresIn)
      setNotice(session.opened ? "Finish CodeBuddy Intl sign-in in your browser. This window will connect the account." : "Open or copy the CodeBuddy Intl sign-in URL, then enter the code shown here.")
      return true
    }
    if (action === "codebuddy.oauth.poll") {
      const value = result.data as { pending?: boolean; credential?: string; label?: string; identifier?: string; tier?: string }
      if (value.credential) void saveCodeBuddyAccount(value)
      return true
    }
    return false
  }
  const handleCodeBuddyQuotaResult = (action: GatewayAction, providerId: string | undefined, result: GatewayResult) => {
    if (action !== "account.sync" || providerId !== "codebuddy-intl") return false
    const synced = result.data as { plan?: string; percent?: number }
    void refresh().then(() => setNotice(`CodeBuddy Intl quota synced${synced.plan ? ` · ${synced.plan}` : ""}${synced.percent !== undefined ? ` · Monthly ${synced.percent}% used` : ""}.`))
    return true
  }
  const handleCodexResult = (action: GatewayAction, result: GatewayResult) => {
    // PV-033: the sign-in flow shows a started session itself (a start answered after Cancel is ended).
    if (action === "codex.oauth.start" || action === "codex.oauth.cancel") return true
    if (action === "codex.oauth.poll" || action === "codex.oauth.exchange") {
      const value = result.data as { pending?: boolean; authorized?: boolean; credential?: string; email?: string; identifier?: string; tier?: string }
      if (value?.authorized) void saveCodexAccount(value)
      return true
    }
    if (action === "codex.auth.discover") { const value = result.data as { credential?: string }; if (value.credential) setCodexAuthJson(value.credential); return true }
    return false
  }
  const handleGatewayFailure = (action: GatewayAction, result: GatewayResult) => {
    if (action === "grok.device.poll" || action === "grok.browser.poll") {
      setDeviceWait(false)
      if (action === "grok.device.poll") setDeviceSession(undefined)
    }
    if (action.startsWith("antigravity.oauth.")) setAntigravityWait(false)
    if (action.startsWith("copilot.oauth.")) setCopilotWait(false)
    if (action === "cursor.oauth.poll") setCursorWait(false)
    if (action === "codebuddy.oauth.poll") setCodebuddyWait(false)
    if (action.startsWith("codex.oauth.")) setCodexWait(false)
    const retry = result.errorCode !== "callback_port_busy" ? undefined
      : action === "codex.oauth.start" ? startCodexAuth
      : action === "grok.browser.start" ? () => void startGrokAuth(true)
      : undefined
    setRetrySignIn(() => retry)
    // kilocode_change start (CannonBolt UX-010): a list that never arrived is shown in the grid, not as a notice over "Loading"
    if (action === "providers.list") {
      setLoadError(friendlyGatewayError(result.error))
      if (!providers().length) return
    }
    // kilocode_change end
    // kilocode_change (CannonBolt PV-021): Copilot saves the account itself, so its poll is what refuses another person's sign-in
    if (action === "copilot.oauth.poll" && reconnect()) { closeSignIns(); setReconnect(undefined) }
    setNotice(result.error ?? "The request could not be completed.")
  }
  const isGrokAction = (action: GatewayAction) => [
    "grok.device.start", "grok.device.poll", "grok.browser.start", "grok.browser.poll",
    "grok.browser.exchange", "grok.auth.discover", "account.sync",
  ].includes(action)
  const isProviderMutation = (action: GatewayAction) => [
    "account.add", "account.patch", "account.remove", "account.reorder", "provider.patch",
    "provider.refreshModels", "models.patch", "models.add", "models.remove",
  ].includes(action)
  // kilocode_change start (CannonBolt PV-021): Copilot's account is saved by Gateway-Lite; a reconnected one says so
  const handleCopilotPoll = (result: GatewayResult) => {
    const value = result.data as { pending?: boolean; authorized?: boolean; warning?: string; account?: { label?: string } }
    if (!value.authorized) return
    setCopilotWait(false); setCopilotConnect(false); setCopilotSession(undefined)
    const target = reconnect()
    setReconnect(undefined)
    const notice = value.warning ?? (target ? `Reconnected ${target.name}.` : `Connected ${value.account?.label ?? "GitHub Copilot account"}.`)
    void refresh().then(() => setNotice(notice))
  }
  // kilocode_change end
  const handleGatewayResult = (
    result: GatewayResult,
    action: GatewayAction,
    providerId?: string,
    accountId?: string,
    payload?: Record<string, unknown>,
  ) => {
    if (!result.ok) { handleGatewayFailure(action, result); return }
    setRetrySignIn(undefined)
    if (action === "copilot.oauth.start") {
      const session = result.data as CopilotOAuthSession
      setCopilotSession(session)
      setCopilotWait(true)
      setCopilotRemaining(session.expiresIn)
      setNotice("Enter the GitHub device code in your browser. Tokens stay inside Gateway-Lite.")
      return
    }
    if (action === "copilot.oauth.poll") { handleCopilotPoll(result); return } // kilocode_change (CannonBolt PV-021)
    if (handleAntigravityResult(action, result)) return
    if (handleCodexResult(action, result)) return
    if (handleCursorResult(action, result)) return
    if (handleCodeBuddyResult(action, result)) return
    if (handleCodeBuddyQuotaResult(action, providerId, result)) return
    if (action === "account.sync" && providerId === "cursor") {
      const synced = result.data as { plan?: string; quotas?: Record<string, number> }
      const quotas = Object.entries(synced.quotas ?? {}).map(([metric, used]) => `${metric} ${used}% used`).join(" · ")
      void refresh().then(() => setNotice(`Cursor quota synced${synced.plan ? ` · ${synced.plan}` : ""}${quotas ? ` · ${quotas}` : ""}.`))
      return
    }
    if (isGrokAction(action)) { handleGrokResult(action, result); return }
    if (action === "providers.list" && Array.isArray(result.data)) {
      setProviders(result.data as Provider[])
      window.dispatchEvent(new Event(PROVIDERS_CHANGED_EVENT)) // kilocode_change (CannonBolt PV-021): the sidebar shows it at once
      setListLoaded(true) // kilocode_change (CannonBolt UX-010)
      setLoadError("") // kilocode_change (CannonBolt UX-010)
      setNotice("")
      return
    }
    if (isProviderMutation(action)) {
      setNotice("Changes saved.")
      refresh()
      return
    }
    handleTestResult(result, action, providerId, accountId, payload)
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
    if (action === "local.detect") return // kilocode_change (CannonBolt PV-020): the On this PC section shows its own result
    handleGatewayResult(result, action, providerId, accountId, payload)
  })
  const onEscape = (event: KeyboardEvent) => { if (event.key === "Escape") props.onClose() }
  onMount(() => { if (!props.embedded) window.addEventListener("keydown", onEscape); refresh(); void detectLocal() }) // kilocode_change (CannonBolt PV-020): detectLocal
  onCleanup(() => { window.removeEventListener("keydown", onEscape); unsubscribe(); pending.clear() })
  createEffect(() => {
    const session = deviceSession()
    if (!session || !deviceWait()) return
    const deadline = deviceDeadline() || Date.now() + session.expiresIn * 1000
    let stopped = false
    const tick = async () => {
      if (stopped) return
      const remaining = Math.max(0, Math.ceil((deadline - Date.now()) / 1000))
      setDeviceRemaining(remaining)
      if (!remaining) { setDeviceWait(false); setNotice("Device code expired. Start a new connection."); return }
      const action = session.flow === "browser" ? "grok.browser.poll" : "grok.device.poll"
      const result = await request(action, "grok-build", undefined, { sessionId: session.sessionId })
      if (!result.ok) { setDeviceWait(false); setNotice(result.error ?? "Grok Build authorization failed."); return }
      const value = result.data as { pending?: boolean }
      if (value.pending && !stopped) timer = setTimeout(() => void tick(), (deviceSession()?.interval ?? session.interval) * 1000)
    }
    let timer = setTimeout(() => void tick(), session.interval * 1000)
    const countdown = window.setInterval(() => setDeviceRemaining(Math.max(0, Math.ceil((deadline - Date.now()) / 1000))), 1000)
    onCleanup(() => { stopped = true; clearTimeout(timer); clearInterval(countdown) })
  })
  createEffect(() => {
    const session = antigravitySession()
    if (!session || !antigravityWait()) return
    let stopped = false
    let timer: ReturnType<typeof setTimeout>
    const poll = async () => {
      if (stopped) return
      const result = await request("antigravity.oauth.poll", "antigravity", undefined, { sessionId: session.sessionId })
      if (!stopped && result.ok && (result.data as { pending?: boolean }).pending) timer = setTimeout(() => void poll(), Math.max(2, session.interval) * 1000)
    }
    timer = setTimeout(() => void poll(), Math.max(2, session.interval) * 1000)
    onCleanup(() => { stopped = true; clearTimeout(timer) })
  })
  createEffect(() => {
    const session = codexSession()
    if (!session || !codexWait()) return
    let stopped = false
    let timer: ReturnType<typeof setTimeout>
    const poll = async () => {
      if (stopped) return
      const result = await request("codex.oauth.poll", "openai-codex", undefined, { sessionId: session.sessionId })
      if (!stopped && result.ok && (result.data as { pending?: boolean }).pending) timer = setTimeout(() => void poll(), 1500)
    }
    timer = setTimeout(() => void poll(), 1500)
    onCleanup(() => { stopped = true; clearTimeout(timer) })
  })

  createEffect(() => {
    const session = codebuddySession()
    if (!session || !codebuddyWait()) return
    const deadline = Date.now() + session.expiresIn * 1000
    let stopped = false
    let timer: ReturnType<typeof setTimeout>
    const poll = async () => {
      if (stopped) return
      const remaining = Math.max(0, Math.ceil((deadline - Date.now()) / 1000)); setCodebuddyRemaining(remaining)
      if (!remaining) { setCodebuddyWait(false); setNotice("CodeBuddy Intl sign-in expired. Start again."); return }
      const result = await request("codebuddy.oauth.poll", "codebuddy-intl", undefined, { sessionId: session.sessionId })
      if (!stopped && result.ok && (result.data as { pending?: boolean }).pending) timer = setTimeout(() => void poll(), Math.max(2, session.interval) * 1000)
    }
    timer = setTimeout(() => void poll(), session.interval * 1000)
    const countdown = window.setInterval(() => setCodebuddyRemaining(Math.max(0, Math.ceil((deadline - Date.now()) / 1000))), 1000)
    onCleanup(() => { stopped = true; clearTimeout(timer); clearInterval(countdown) })
  })

  createEffect(() => {
    const session = copilotSession()
    if (!session || !copilotWait()) return
    const deadline = Date.now() + session.expiresIn * 1000
    let stopped = false
    let timer: ReturnType<typeof setTimeout>
    const poll = async () => {
      if (stopped) return
      const remaining = Math.max(0, Math.ceil((deadline - Date.now()) / 1000))
      setCopilotRemaining(remaining)
      if (!remaining) { setCopilotWait(false); setNotice("GitHub device code expired. Start a new connection."); return }
      // kilocode_change (CannonBolt PV-021): into the account being reconnected
      const target = reconnect()
      const result = await request("copilot.oauth.poll", "github-copilot", undefined, { sessionId: session.sessionId, ...(target ? { accountId: target.accountId } : {}) })
      if (!stopped && result.ok && (result.data as { pending?: boolean }).pending) timer = setTimeout(() => void poll(), Math.max(2, session.interval) * 1000)
    }
    timer = setTimeout(() => void poll(), Math.max(2, session.interval) * 1000)
    const countdown = window.setInterval(() => setCopilotRemaining(Math.max(0, Math.ceil((deadline - Date.now()) / 1000))), 1000)
    onCleanup(() => { stopped = true; clearTimeout(timer); clearInterval(countdown) })
  })

  createEffect(() => {
    const session = cursorSession()
    if (!session || !cursorWait()) return
    const deadline = Date.now() + session.expiresIn * 1000
    let stopped = false
    let timer: ReturnType<typeof setTimeout>
    const poll = async () => {
      if (stopped) return
      if (Date.now() >= deadline) { setCursorWait(false); setNotice("Cursor sign-in expired. Start again."); return }
      const result = await request("cursor.oauth.poll", "cursor", undefined, { sessionId: session.sessionId })
      if (!stopped && result.ok && (result.data as { pending?: boolean }).pending) timer = setTimeout(() => void poll(), 1800)
    }
    timer = setTimeout(() => void poll(), 1200)
    onCleanup(() => { stopped = true; clearTimeout(timer) })
  })

  const connectedCount = () => providers().reduce((sum, provider) => sum + provider.accounts.filter((account) => account.hasKey).length, 0)
  const visibleProviders = () => providers().filter((provider) => `${provider.friendlyName} ${provider.id}`.toLowerCase().includes(search().toLowerCase()))
  // kilocode_change (CannonBolt UX-010): with no account yet, the grid head says how to start
  const gridHint = () =>
    connectedCount() || !providers().length
      ? "Credentials are held by Gateway-Lite and excluded from metadata files."
      : "No account yet: pick a provider below to connect your first one. Credentials stay inside Gateway-Lite."
  // kilocode_change (CannonBolt UX-010)
  const listView = () =>
    providerListView({
      total: providers().length,
      visible: visibleProviders().length,
      loaded: listLoaded(),
      loadError: loadError(),
    })
  const accountMatches = (account: Account) => {
    const matchesFilter = accountMatchesFilter(account, filter())
    return matchesFilter && `${account.label} ${account.id} ${account.identifier ?? ""}`.toLowerCase().includes(search().toLowerCase())
  }
  const modelIsWorking = (provider: Provider, model: Model) => testResults()[`${provider.id}:model:${model.id}`]?.ok === true || model.verified === true
  const visibleModels = () => (selected()?.models ?? []).filter((model) => `${model.id} ${model.name ?? ""}`.toLowerCase().includes(search().toLowerCase()) && (modelFilter() === "all" || (modelFilter() === "visible" && model.visible !== false) || (modelFilter() === "hidden" && model.visible === false) || (modelFilter() === "free" && model.free) || (modelFilter() === "paid" && model.free === false) || (modelFilter() === "working" && selected() && modelIsWorking(selected()!, model))))
  const verifiedAccountLabels = (provider: Provider, model: Model) => (model.verifiedAccountIds ?? []).map((id) => provider.accounts.find((account) => account.id === id)?.label ?? id).join(", ")
  const modelTestKey = (providerId: string, modelId: string) => `${providerId}:${modelId}`
  const testModel = async (provider: Provider, modelId: string) => {
    const key = modelTestKey(provider.id, modelId)
    if (testingModels()[key]) return
    setTestResults((current) => { const next = { ...current }; delete next[`${provider.id}:model:${modelId}`]; return next })
    setTestingModels((current) => ({ ...current, [key]: true }))
    try { await request("provider.test", provider.id, undefined, { modelId }) }
    finally { setTestingModels((current) => ({ ...current, [key]: false })) }
  }
  const testAllModels = async (provider: Provider, only?: Model[]) => {
    const models = only ?? testableModels(provider) // kilocode_change (CannonBolt PV-014): the filter is in connect-wizard.ts; the wizard tests a few
    if (!models.length || batchState().running) return
    setTestResults((current) => { const next = { ...current }; for (const model of models) delete next[`${provider.id}:model:${model.id}`]; return next })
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
        if (cursor < models.length) await new Promise((resolve) => setTimeout(resolve, provider.id === "antigravity" ? 600 : 140))
      }
    }
    try { await Promise.all(Array.from({ length: Math.min(provider.id === "antigravity" ? 1 : 2, models.length) }, worker)) }
    finally { setBatchState((current) => ({ ...current, running: false })) }
  }
  const saveAccount = () => {
    const provider = selected()
    // kilocode_change start (CannonBolt PV-014): the label is optional, as the form says
    const problem = keyFormProblem({ secret: secret() })
    if (!provider || problem) { setNotice(problem ?? "Choose a provider first."); return }
    // kilocode_change end
    request("account.add", provider.id, undefined, { label: label().trim() || `Manual API key ${provider.accounts.length + 1}`, identifier: identifier().trim(), key: secret(), priority: Number(priority()) || provider.accounts.length })
    setSecret(""); setLabel(""); setIdentifier(""); setPriority(""); setAccountForm(false)
  }
  const startGrokAuth = async (browserLogin: boolean) => {
    setDeviceSession(undefined); setDeviceWait(false)
    const result = await request(browserLogin ? "grok.browser.start" : "grok.device.start", "grok-build")
    if (!result.ok) setNotice(result.error ?? "Could not start Grok Build authorization.")
  }
  const startAntigravityAuth = () => { setAntigravityWait(true); setAntigravitySession(undefined); setAntigravityCallback(""); void request("antigravity.oauth.start", "antigravity") }
  // kilocode_change start (CannonBolt PV-033): the dialog opens on a choice; only Browser login starts a sign-in session
  const codexFlow = new CodexConnect({
    start: async () => {
      setCodexCallback("")
      const result = await request("codex.oauth.start", "openai-codex")
      return result.ok ? (result.data as CodexOAuthSession) : undefined
    },
    cancel: (sessionId) => { void request("codex.oauth.cancel", "openai-codex", undefined, { sessionId }) },
    show: (session, waiting) => { setCodexSession(session); setCodexWait(waiting) },
  })
  const openCodexConnect = () => { setCodexConnect(true); setCodexTab("browser"); setCodexAuthJson(""); setCodexCallback(""); codexFlow.open() }
  const startCodexAuth = () => { void codexFlow.signIn() }
  const closeCodexConnect = () => { codexFlow.end(); setCodexConnect(false) }
  const selectCodexTab = (tab: "browser" | "import") => { setCodexTab(tab); if (tab === "import") codexFlow.end() }
  // kilocode_change end
  const startCopilotAuth = () => { setCopilotConnect(true); setCopilotSession(undefined); setCopilotWait(false); setNotice(""); void request("copilot.oauth.start", "github-copilot") }
  const startCodeBuddyAuth = () => { setCodebuddyConnect(true); setCodebuddySession(undefined); setCodebuddyWait(false); setNotice(""); void request("codebuddy.oauth.start", "codebuddy-intl") }
  const openCursorConnect = () => { setCursorConnect(true); setCursorTab("login"); setCursorSession(undefined); setCursorWait(false); setCursorToken(""); setCursorLabel(""); setNotice("") }; const startCursorAuth = () => { setCursorSession(undefined); setCursorWait(false); void request("cursor.oauth.start", "cursor") }
  // kilocode_change start (CannonBolt PV-014): Add account opens the connect wizard: About, then the provider's own
  // sign-in (or a key, or nothing for a local runtime), then a test of its models that adds the working ones to Agent.
  const startConnect = (provider: Provider) => {
    if (provider.id === "grok-build") { setGrokConnect(true); setGrokTab("browser"); return }
    if (provider.id === "antigravity") { startAntigravityAuth(); return }
    if (provider.id === "openai-codex") { openCodexConnect(); return } // kilocode_change (CannonBolt PV-033)
    if (provider.id === "github-copilot") { startCopilotAuth(); return }
    if (provider.id === "cursor") { openCursorConnect(); return }
    if (provider.id === "codebuddy-intl") { startCodeBuddyAuth(); return }
  }
  const wizardProvider = () => providers().find((provider) => provider.id === wizard()?.providerId)
  const wizardGuide = () => { const provider = wizardProvider(); return provider ? connectGuide(provider) : undefined }
  const openWizard = (provider: Provider, step: WizardStep = "about") => {
    setAccountForm(false); setSecret(""); setLabel(""); setIdentifier(""); setPriority(""); setNotice("")
    setReconnect(undefined) // kilocode_change (CannonBolt PV-021): this adds an account
    setWizard({ providerId: provider.id, step, accountsBefore: accountsWithKey(provider), keysBefore: accountsAdded([], provider), tested: [], testing: false, skip: {} })
  }
  const addAccount = (provider: Provider) => openWizard(provider)
  const closeSignIns = () => {
    setGrokConnect(false); setDeviceWait(false); setDeviceSession(undefined)
    setAntigravityWait(false); setAntigravitySession(undefined)
    if (codexConnect()) closeCodexConnect()
    setCopilotConnect(false); setCopilotWait(false)
    setCursorConnect(false); setCursorWait(false); setCursorSession(undefined)
    setCodebuddyConnect(false); setCodebuddyWait(false)
  }
  const closeWizard = () => { setWizard(undefined); closeSignIns(); setSecret(""); setLabel("") }
  // kilocode_change start (CannonBolt PV-021): Reconnect signs in again, or takes a new key, for the same account
  const startReconnect = (provider: Provider, account: Account) => {
    closeWizard(); setAccountForm(false); setNotice("")
    const target = reconnectTarget(provider.id, account, account.identifier ? maskedIdentifier(account.identifier) : account.label)
    setReconnect(target)
    if (target.how === "key") return
    startConnect(provider)
    if (provider.id === "grok-build") void startGrokAuth(true)
  }
  const closeKeyReconnect = () => { setReconnect(undefined); setSecret(""); setNotice("") }
  const saveReconnectKey = async () => {
    const target = reconnect()
    const problem = keyFormProblem({ secret: secret() })
    if (!target || problem) { setNotice(problem ?? "Choose an account first."); return }
    const saved = await request("account.patch", target.providerId, target.accountId, { key: secret().trim() })
    if (!saved.ok) return
    closeKeyReconnect()
    // A new key isn't known to work until the provider takes it: the row says which.
    await request("account.test", target.providerId, target.accountId)
  }
  const keyReconnect = () => {
    const target = reconnect()
    const provider = target?.how === "key" ? providers().find((item) => item.id === target.providerId) : undefined
    return target && provider ? { target, provider, page: connectGuide(provider).keyPage } : undefined
  }
  const reconnectNote = () => (
    <Show when={reconnect()}>{(target) => <p class="am-wizard-note am-reconnect-note">Reconnecting <strong>{target().name}</strong>. It keeps its priority, its settings and its combo steps.</p>}</Show>
  )
  const keyReconnectDialog = () => (
    <Show when={keyReconnect()}>
      {(current) => (
        <div class="am-grok-connect-scrim" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) closeKeyReconnect() }}>
          <section class="am-grok-connect am-connect-wizard" role="dialog" aria-modal="true" aria-labelledby="cb-reconnect-title">
            <header><h2 id="cb-reconnect-title">Reconnect {current().provider.friendlyName}</h2><button aria-label="Close" onClick={closeKeyReconnect}>×</button></header>
            {reconnectNote()}
            <div class="am-grok-import am-wizard-key">
              <Show when={current().page} fallback={<p>Paste the service's new API key.</p>}>{(page) => <p>Create a key on the provider's page, then paste it here: <a href={page().url} target="_blank" rel="noreferrer">{page().label} ↗</a></p>}</Show>
              <label>New API key<input type="password" autocomplete="new-password" value={secret()} onInput={(event) => setSecret(event.currentTarget.value)} placeholder="Paste API key"/></label>
            </div>
            <Show when={notice()}><p class="am-wizard-notice" role="status">{notice()}</p></Show>
            <footer>
              <span class="am-grok-auth-note">Credentials are held by Gateway-Lite.</span>
              <button onClick={closeKeyReconnect}>Cancel</button><button class="primary" disabled={busy() || !secret().trim()} onClick={() => void saveReconnectKey()}>Save and test</button>
            </footer>
          </section>
        </div>
      )}
    </Show>
  )
  // kilocode_change end
  const continueWizard = () => {
    const current = wizard(); const provider = wizardProvider(); const guide = wizardGuide()
    if (!current || !provider || !guide) return
    setNotice("")
    setWizard({ ...current, step: "connect" })
    if (guide.method === "oauth" || guide.method === "device") startConnect(provider)
  }
  const runWizardTests = async () => {
    const current = wizard()
    if (!current || current.step === "test") return
    let provider = wizardProvider()
    if (!provider) return
    closeSignIns()
    setWizard({ ...current, step: "test", testing: true })
    // A provider that lists its models live lists them once it has a credential.
    if (!testableModels(provider).length) { await request("provider.refreshModels", provider.id); await refresh(); provider = wizardProvider() ?? provider }
    const models = wizardTestModels(provider)
    setWizard((now) => now && now.providerId === current.providerId ? { ...now, tested: models.map((model) => model.id) } : now)
    try { if (models.length) await testAllModels(provider, models) }
    finally { setWizard((now) => now && now.providerId === current.providerId ? { ...now, testing: false } : now) }
  }
  // kilocode_change start (CannonBolt PV-020): find the local runtimes, and connect one in one click
  const detectLocal = async () => {
    if (localLooking()) return
    setLocalLooking(true)
    try {
      const result = await request("local.detect")
      if (result.ok) { setLocalFound(result.data as LocalDetection); setLocalError("") }
      else { setLocalFound(undefined); setLocalError(`Couldn't look for local runtimes. ${friendlyGatewayError(result.error)}`) }
    } finally { setLocalLooking(false) }
  }
  // Connects at the address it was found on, then tests its models, offering the working ones for Agent.
  const connectLocal = async (runtime: LocalRuntime) => {
    if (localConnecting()) return
    setLocalConnecting(runtime.providerId)
    try {
      const result = await request("local.connect", runtime.providerId, undefined, { baseUrl: runtime.baseUrl })
      if (!result.ok) return
      await refresh()
      void detectLocal()
      const provider = providers().find((item) => item.id === runtime.providerId)
      if (!provider) return
      openWizard(provider, "connect")
      await runWizardTests()
    } finally { setLocalConnecting(undefined) }
  }
  const localSection = () => (
    <section class="am-providers-card am-providers-local" aria-label="On this PC">
      <div class="am-providers-section-heading am-providers-section-toolbar">
        <div><h3>On this PC</h3><p>Model runtimes Gateway-Lite found here. Nothing you send their models leaves this PC.</p></div>
        <div class="am-providers-actions"><button disabled={localLooking()} onClick={() => void detectLocal()}><Show when={localLooking()} fallback={<>Look again</>}><span class="am-providers-spinner" aria-hidden="true"/>Looking…</Show></button></div>
      </div>
      <Show when={localFound()} fallback={<p class="am-providers-local-note">{localError() || (localLooking() ? "Looking for local runtimes…" : NOTHING_FOUND)}</p>}>
        {(found) => (
          <div class="am-providers-local-list">
            <Show when={!found().runtimes.length && !found().notAnswering.length}><p class="am-providers-local-note">{NOTHING_FOUND}</p></Show>
            <For each={found().runtimes}>{(runtime) => (
              <article class="am-providers-local-runtime">
                <div>
                  <strong>{runtime.name}</strong>
                  <span>{runtimeSummary(runtime)} · <code>{runtime.baseUrl}</code></span>
                  <Show when={runtime.models.length}>
                    <ul class="am-providers-local-models">
                      <For each={runtime.models.slice(0, 6)}>{(model) => <li title={model.id}>{model.name ?? model.id}<Show when={modelFacts(model)}>{(facts) => <em> · {facts()}</em>}</Show></li>}</For>
                      <Show when={runtime.models.length > 6}><li>+{runtime.models.length - 6} more</li></Show>
                    </ul>
                  </Show>
                </div>
                <div class="am-providers-actions">
                  <Show when={!runtime.connected} fallback={<><span class="am-providers-local-connected">✓ Connected</span><button aria-label={`${runtime.name} models`} onClick={() => { setSelectedId(runtime.providerId); setNotice("") }}>Models</button></>}>
                    <button class="primary" disabled={Boolean(localConnecting())} aria-label={`Connect ${runtime.name}`} onClick={() => void connectLocal(runtime)}><Show when={localConnecting() === runtime.providerId} fallback={<>Connect</>}><span class="am-providers-spinner" aria-hidden="true"/>Connecting…</Show></button>
                  </Show>
                </div>
              </article>
            )}</For>
            <For each={found().notAnswering}>{(item) => <p class="am-providers-local-note">{notAnsweringText(item.name)}</p>}</For>
          </div>
        )}
      </Show>
    </section>
  )
  // kilocode_change end
  const wizardOffer = () => {
    const current = wizard(); const provider = wizardProvider()
    if (!current || !provider || current.testing) return []
    return modelsToAdd(provider, current.tested, (id) => testResults()[`${provider.id}:model:${id}`]?.ok === true)
  }
  // kilocode_change start (CannonBolt GW-038): a second key for models already in Agent is no failure
  const wizardResult = () => {
    const current = wizard()!; const provider = wizardProvider()!
    const inAgent = answeredInAgent(provider, current.tested, (id) => testResults()[`${provider.id}:model:${id}`], accountsAdded(current.keysBefore, provider))
    return wizardResultText(current.tested.length, wizardOffer().length, inAgent)
  }
  // kilocode_change end
  const wizardChosen = () => wizardOffer().filter((model) => !wizard()?.skip[model.id])
  const addWizardModels = async () => {
    const provider = wizardProvider()
    if (!provider) return
    let added = 0
    for (const model of wizardChosen()) {
      const result = await request("models.patch", provider.id, undefined, { modelId: model.id, agentEnabled: true })
      if (result.ok) added++
    }
    setWizard((now) => now && { ...now, added })
  }
  // The key form, or a sign-in, saved an account: test the provider's models.
  createEffect(() => {
    const current = wizard()
    if (current?.step !== "connect") return
    if (connectedSince(current.accountsBefore, providers().find((provider) => provider.id === current.providerId))) untrack(() => void runWizardTests())
  })
  // A sign-in dialog closed: after it saved an account, test; when it was closed without one, the wizard ends.
  const signInOpen = () => grokConnect() || antigravityWait() || codexConnect() || copilotConnect() || cursorConnect() || codebuddyConnect()
  const settleSignIn = async () => {
    const current = wizard()
    if (current?.step !== "connect") return
    await refresh()
    const now = wizard()
    if (now?.step !== "connect" || now.providerId !== current.providerId) return
    if (connectedSince(now.accountsBefore, wizardProvider())) await runWizardTests()
    else setWizard(undefined)
  }
  createEffect(on(signInOpen, (open, wasOpen) => { if (wasOpen && !open) untrack(() => void settleSignIn()) }, { defer: true }))
  const wizardSteps = () => (
    <>{reconnectNote()}{/* kilocode_change (CannonBolt PV-021) */}
    <Show when={wizard()}>
      {(current) => {
        const labels = () => stepLabels(wizardGuide()?.method ?? "key")
        const at = () => WIZARD_STEPS.indexOf(current().step)
        return <ol class="am-wizard-steps" aria-label="Connect steps"><For each={WIZARD_STEPS}>{(step, index) => <li classList={{ active: at() === index(), done: at() > index() }} aria-current={at() === index() ? "step" : undefined}><span>{index() + 1}</span>{labels()[step]}</li>}</For></ol>
      }}
    </Show></>
  )
  // The wizard's own steps (About, a key, a local runtime, Test and add); a sign-in step shows in the provider's dialog.
  const wizardAt = (step: WizardStep, method?: string) => wizard()?.step === step && (!method || wizardGuide()?.method === method)
  const wizardOwnStep = () => Boolean(wizard() && wizardProvider()) && (wizardAt("about") || wizardAt("test") || wizardAt("connect", "key") || wizardAt("connect", "local"))
  const wizardAbout = () => (
    <div class="am-grok-device am-wizard-about">
      <dl>
        <dt>What it gives</dt><dd>{wizardGuide()!.gives}</dd>
        <dt>What it costs</dt><dd>{wizardGuide()!.cost}</dd>
        <dt>How you connect</dt><dd>{methodText(wizardGuide()!.method)}</dd>
      </dl>
      <Show when={wizardGuide()!.note}>{(note) => <p class="am-wizard-note">{note()}</p>}</Show>
      <Show when={wizardGuide()!.keyPage}>{(page) => <a class="am-wizard-link" href={page().url} target="_blank" rel="noreferrer">{page().label} ↗</a>}</Show>
    </div>
  )
  const wizardKey = () => (
    <div class="am-grok-import am-wizard-key">
      <Show when={wizardGuide()!.keyPage} fallback={<p>Paste the service's API key.</p>}>{(page) => <p>Create a key on the provider's page, then paste it here: <a href={page().url} target="_blank" rel="noreferrer">{page().label} ↗</a></p>}</Show>
      <label>API key<input type="password" autocomplete="new-password" value={secret()} onInput={(event) => setSecret(event.currentTarget.value)} placeholder="Paste API key"/></label>
      <label>Account label (optional)<input value={label()} onInput={(event) => setLabel(event.currentTarget.value)} placeholder={`Manual API key ${wizardProvider()!.accounts.length + 1}`}/></label>
    </div>
  )
  const wizardLocal = () => (
    <div class="am-grok-device">
      <p>Nothing to sign in to. Gateway-Lite looks for {wizardProvider()!.friendlyName} at <code>{wizardProvider()!.baseUrl ?? "its default address"}</code>{wizardProvider()!.liveModelCount ? ` and lists ${countText(wizardProvider()!.liveModelCount!, "model")} there` : ""}.</p>
      <p>Start {wizardProvider()!.friendlyName} on this PC with at least one model loaded, then test.</p>
    </div>
  )
  const wizardTotal = () => testableModels(wizardProvider()!).length
  const wizardOfferList = () => (
    <Show when={wizardOffer().length} fallback={<p>{wizardResult()}</p>}>{/* kilocode_change (CannonBolt GW-038) */}
      <p>{wizardResult()}</p>{/* kilocode_change (CannonBolt GW-038) */}
      <ul class="am-wizard-models"><For each={wizardOffer()}>{(model) => <li><label><input type="checkbox" checked={!wizard()!.skip[model.id]} onChange={(event) => { const checked = event.currentTarget.checked; setWizard((now) => now && { ...now, skip: { ...now.skip, [model.id]: !checked } }) }}/>{model.name ?? model.id}</label></li>}</For></ul>
    </Show>
  )
  const wizardResults = () => (
    <Show when={wizard()!.tested.length} fallback={<p>{wizardProvider()!.friendlyName} lists no chat models yet. {wizardGuide()!.method === "local" ? "Check that it is running with a model loaded" : "Check the credential"}, then test from the provider's model list.</p>}>
      <Show when={wizard()!.added === undefined} fallback={<p class="am-wizard-note">Added {countText(wizard()!.added!, "model")} to Agent. Pick {wizard()!.added === 1 ? "it" : "them"} in the composer under Combos &amp; models.</p>}>{wizardOfferList()}</Show>
      <Show when={wizardTotal() > wizard()!.tested.length}><p class="am-wizard-more">Tested the first {wizard()!.tested.length} of {wizardTotal()} models. Test the rest from the provider's model list.</p></Show>
    </Show>
  )
  const wizardTest = () => (
    <div class="am-grok-device am-wizard-test">
      <Show when={!wizard()!.testing} fallback={<div class="am-grok-wait"><span class="am-providers-spinner" aria-hidden="true"/><strong>{batchState().total ? `Testing models: ${batchState().done} of ${batchState().total}` : "Loading models…"}</strong></div>}>{wizardResults()}</Show>
    </div>
  )
  const wizardCanAdd = () => !wizard()?.testing && wizard()?.added === undefined && wizardOffer().length > 0
  const wizardFooter = () => (
    <footer>
      <span class="am-grok-auth-note">{wizardAt("test") ? "Models stay in Agent until you turn them off in the provider's model list." : "Credentials are held by Gateway-Lite."}</span>
      <Show when={wizardAt("about")}><button onClick={closeWizard}>Cancel</button><button class="primary" onClick={continueWizard}>Continue</button></Show>
      <Show when={wizardAt("connect", "key")}><button onClick={closeWizard}>Cancel</button><button class="primary" disabled={busy() || !secret().trim()} onClick={saveAccount}>Save and test</button></Show>
      <Show when={wizardAt("connect", "local")}><button onClick={closeWizard}>Cancel</button><button class="primary" disabled={busy()} onClick={() => void runWizardTests()}>Test models</button></Show>
      <Show when={wizardAt("test")}>
        <Show when={wizardCanAdd()} fallback={<button class="primary" disabled={wizard()?.testing} onClick={closeWizard}>Done</button>}>
          <button onClick={closeWizard}>Skip</button><button class="primary" disabled={busy() || !wizardChosen().length} onClick={() => void addWizardModels()}>Add {countText(wizardChosen().length, "model")} to Agent</button>
        </Show>
      </Show>
    </footer>
  )
  const wizardDialog = () => (
    <Show when={wizardOwnStep()}>
      <div class="am-grok-connect-scrim" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) closeWizard() }}>
        <section class="am-grok-connect am-connect-wizard" role="dialog" aria-modal="true" aria-labelledby="cb-connect-wizard-title">
          <header><h2 id="cb-connect-wizard-title">Connect {wizardProvider()!.friendlyName}</h2><button aria-label="Close" onClick={closeWizard}>×</button></header>
          {wizardSteps()}
          <Show when={wizardAt("about")}>{wizardAbout()}</Show>
          <Show when={wizardAt("connect", "key")}>{wizardKey()}</Show>
          <Show when={wizardAt("connect", "local")}>{wizardLocal()}</Show>
          <Show when={wizardAt("test")}>{wizardTest()}</Show>
          <Show when={!wizardAt("about") && notice()}><p class="am-wizard-notice" role="status">{notice()}</p></Show>
          {wizardFooter()}
        </section>
      </div>
    </Show>
  )
  // kilocode_change end
  const submitCodexCallback = () => { const session = codexSession(); if (session && codexCallback().trim()) void request("codex.oauth.exchange", "openai-codex", undefined, { sessionId: session.sessionId, url: codexCallback().trim() }) }
  const importCodexAuth = async () => {
    if (!codexAuthJson().trim()) { setNotice("Paste the full ~/.codex/auth.json contents first."); return }
    // kilocode_change (CannonBolt PV-021)
    const result = await saveSignIn("openai-codex", { key: codexAuthJson().trim() }, { label: "OpenAI Codex account", priority: providers().find((item) => item.id === "openai-codex")?.accounts.length ?? 0 })
    if (result?.ok) { setCodexAuthJson(""); setCodexConnect(false); refresh() }
  }
  const submitAntigravityCallback = () => {
    const session = antigravitySession()
    if (session && antigravityCallback().trim()) void request("antigravity.oauth.exchange", "antigravity", undefined, { sessionId: session.sessionId, url: antigravityCallback().trim() })
  }
  const completeBrowserCode = async () => {
    const session = deviceSession()
    const code = browserCode().trim()
    if (!session || session.flow !== "browser" || !code) { setNotice("Paste the code displayed by xAI first."); return }
    setDeviceWait(false)
    const result = await request("grok.browser.exchange", "grok-build", undefined, { sessionId: session.sessionId, code })
    // kilocode_change (CannonBolt PV-021): the result handler saves the account; saving it here too added it twice
    if (!result.ok) setNotice(result.error ?? "Grok Build sign-in could not be completed. Check the code and try again.")
  }
  const selectGrokTab = (tab: "device" | "browser" | "import") => {
    if (deviceWait() && deviceSession()?.flow !== tab) {
      setDeviceWait(false)
      setDeviceSession(undefined)
    }
    setGrokTab(tab)
  }
  const importGrokAuth = async () => {
    const provider = providers().find((item) => item.id === "grok-build")
    if (!authJson().trim()) { setNotice("Paste the full ~/.grok/auth.json contents first."); return }
    try {
      const record = JSON.parse(authJson())
      if (!record || typeof record !== "object" || !JSON.stringify(record).includes("refresh_token")) throw new Error("The full auth.json must include refresh_token.")
    } catch (error) { setNotice(error instanceof Error ? error.message : "Invalid auth.json."); return }
    // kilocode_change (CannonBolt PV-021)
    const result = await saveSignIn("grok-build", { key: authJson().trim() }, { label: `Grok Build account ${(provider?.accounts.length ?? 0) + 1}`, priority: provider?.accounts.length ?? 0 })
    if (result?.ok) { setAuthJson(""); setGrokConnect(false); refresh() }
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

  const body = () => (
        <div class="am-providers-body">
          <Show when={notice()}><div class="am-providers-notice" role="status"><span>{notice()}</span><Show when={retrySignIn()}>{(retry) => <button type="button" class="am-providers-notice-retry" onClick={() => { const run = retry(); setRetrySignIn(undefined); setNotice(""); run() }}>Retry</button>}</Show></div></Show>
          <Show when={selected()} fallback={<>
            <div class="am-providers-content"><div class="am-providers-grid-head"><div><span>{connectedCount()} connected account{connectedCount() === 1 ? "" : "s"}</span>{/* kilocode_change (CannonBolt UX-010): first-account hint */}<p>{gridHint()}</p></div><div class="am-providers-actions"><button onClick={refresh} disabled={busy()}>↻ Refresh</button><button class="primary" onClick={() => request("provider.testAll")}>▷ Test all</button></div></div><Show when={listView() === "list" && !search().trim()}>{localSection()}</Show>{/* kilocode_change (CannonBolt PV-020): On this PC */}<div class="am-providers-search"><input aria-label="Search providers" value={search()} onInput={(event) => setSearch(event.currentTarget.value)} placeholder="Search providers"/></div>{/* kilocode_change (CannonBolt UX-010): every empty grid says why and what to do */}<Switch><Match when={listView() === "loading"}><div class="am-providers-loading" role="status"><strong>Loading providers</strong><span>Connecting to Gateway-Lite…</span><button onClick={retryList}>Try again</button></div></Match><Match when={listView() === "failed"}><EmptyState art="error" title="Providers couldn't be loaded" body={loadError()}><button type="button" class="am-cc-btn am-cc-btn-primary" onClick={retryList}>Try again</button></EmptyState></Match><Match when={listView() === "none"}><EmptyState art="providers" title="No providers to show" body="Gateway-Lite answered with an empty list. Run “CannonBolt: Restart Gateway-Lite” from the Command Palette, then try again."><button type="button" class="am-cc-btn" onClick={refresh}>Try again</button></EmptyState></Match><Match when={listView() === "no-match"}><EmptyState art="search" title={`No provider matches “${search().trim()}”`} body="Check the spelling, or clear the search to see every provider."><button type="button" class="am-cc-btn" onClick={() => setSearch("")}>Clear search</button></EmptyState></Match><Match when={listView() === "list"}><div class="am-providers-grid"><For each={visibleProviders()}>{(provider) => <article class="am-providers-provider" onClick={() => { setSelectedId(provider.id); setNotice(""); }}><div class="am-providers-provider-head"><div classList={{ "am-providers-icon": true, "am-providers-grok-icon": provider.id === "grok-build", "am-providers-antigravity-icon": provider.id === "antigravity", "am-providers-codex-icon": provider.id === "openai-codex", "am-providers-copilot-icon": provider.id === "github-copilot", "am-providers-cursor-icon": provider.id === "cursor", "am-providers-codebuddy-icon": provider.id === "codebuddy-intl" }}>{provider.id === "codebuddy-intl" ? <svg viewBox="0 0 32 32" aria-hidden="true"><path d="M3 13h10V3h6v10h10l-7 6h-3v10h-6V19H3z" fill="currentColor"/></svg> : provider.id === "grok-build" ? "◉" : provider.id === "antigravity" ? "A" : provider.id === "openai-codex" ? "⌘" : provider.id === "github-copilot" ? "◉" : provider.id === "cursor" ? <svg viewBox="0 0 32 32" aria-hidden="true"><path d="M16 2 29 9.5v13L16 30 3 22.5v-13L16 2Zm0 4L7 11.2v9.6l9 5.2 9-5.2v-9.6L16 6Zm0 3 8 4.6v4.8L16 23l-8-4.6v-4.8L16 9Z" fill="currentColor"/><path d="m16 9 8 4.6-8 4.6-8-4.6L16 9Z" fill="#f4f1e9"/></svg> : provider.friendlyName.slice(0, 1).toUpperCase()}</div><div><strong>{provider.friendlyName}</strong><span>{limitScopeLabel(provider.limits?.scope ?? provider.limitScope)}</span></div><button class="am-providers-toggle" aria-label={`${provider.enabled ? "Disable" : "Enable"} ${provider.friendlyName}`} aria-pressed={provider.enabled} onClick={(event) => { event.stopPropagation(); request("provider.patch", provider.id, undefined, { enabled: !provider.enabled }) }}><i classList={{ on: provider.enabled }}/></button></div><div class="am-providers-capabilities"><For each={provider.capabilities?.length ? provider.capabilities : ["Chat"]}>{(capability) => <span>{capability}</span>}</For></div>{/* kilocode_change (CannonBolt GW-035) */}<UptimeLine {...uptimeOf(provider)} usable={provider.enabled !== false && provider.accounts.some((account) => account.enabled && account.hasKey)}/><div class="am-providers-card-foot"><span>{provider.accounts.filter((account) => account.enabled && account.hasKey).length ? `${provider.accounts.filter((account) => account.enabled && account.hasKey).length} connected` : "No connections"}<Show when={attentionText([provider])}>{(waiting) => <em class="am-providers-attention-text"> · {waiting()}</em>}</Show></span><button onClick={(event) => { event.stopPropagation(); request("provider.test", provider.id) }}>▷ Test</button></div></article>}</For></div></Match></Switch></div>

          </>}>
            {/* kilocode_change (CannonBolt PV-021): read through the accessor, so the page follows every new list */}
            {(provider) => {
              const ordered = () => [...provider().accounts].sort((a, b) => a.priority - b.priority)
              return (
<div class="am-providers-content">
              <button class="am-providers-back" onClick={() => { setSelectedId(undefined); setSearch(""); setFilter("all") }}>← All providers</button>
              <div class="am-providers-detail-head"><div classList={{ "am-providers-icon": true, "am-providers-grok-icon": provider().id === "grok-build", "am-providers-antigravity-icon": provider().id === "antigravity", "am-providers-codex-icon": provider().id === "openai-codex", "am-providers-copilot-icon": provider().id === "github-copilot", "am-providers-cursor-icon": provider().id === "cursor", "am-providers-codebuddy-icon": provider().id === "codebuddy-intl" }}>{provider().id === "codebuddy-intl" ? <svg viewBox="0 0 32 32" aria-hidden="true"><path d="M3 13h10V3h6v10h10l-7 6h-3v10h-6V19H3z" fill="currentColor"/></svg> : provider().id === "grok-build" ? "◉" : provider().id === "antigravity" ? "A" : provider().id === "openai-codex" ? "⌘" : provider().id === "github-copilot" ? "◉" : provider().id === "cursor" ? <svg viewBox="0 0 32 32" aria-hidden="true"><path d="M16 2 29 9.5v13L16 30 3 22.5v-13L16 2Zm0 4L7 11.2v9.6l9 5.2 9-5.2v-9.6L16 6Zm0 3 8 4.6v4.8L16 23l-8-4.6v-4.8L16 9Z" fill="currentColor"/><path d="m16 9 8 4.6-8 4.6-8-4.6L16 9Z" fill="#f4f1e9"/></svg> : provider().friendlyName.slice(0, 1).toUpperCase()}</div><div><span class="am-providers-eyebrow">PROVIDER</span><h2>{provider().friendlyName}</h2><p>{provider().accounts.filter((account) => account.hasKey).length} connected account{provider().accounts.filter((account) => account.hasKey).length === 1 ? "" : "s"} · {limitScopeLabel(provider().limits?.scope ?? provider().limitScope)}</p></div><div class="am-providers-actions"><button disabled={busy()} onClick={() => request("provider.refreshModels", provider().id)}>↻ Refresh models</button></div></div>
              <Show when={breakerNotice(uptime.breakerOf(provider()))}>{(notice) => <section classList={{ "am-providers-card": true, "am-providers-breaker": true, warn: notice().tone === "warn" }} role="status"><div><strong>{notice().title}</strong><span>{notice().detail}</span></div></section>}</Show>
              <UptimeCard {...uptimeOf(provider())}/>{/* kilocode_change (CannonBolt GW-035) */}
              <Show when={provider().lockedModels?.length}><section class="am-providers-card am-providers-breaker warn" role="status"><div><strong>Models locked on this provider's own key</strong><span>A request for these models goes to the next step until the wait ends.</span></div><div class="am-providers-locks"><For each={provider().lockedModels ?? []}>{(lock) => <span class="am-providers-quota am-providers-lock" title={modelLockTitle(lock, "provider")}>{modelLockLabel(lock)}</span>}</For></div></section></Show>
              <section class="am-providers-card am-providers-retry"><div><strong>Retry delay</strong><span>Provider Retry-After values take precedence over this delay.</span></div><select value={provider().retryDelaySeconds ?? 60} onChange={(event) => request("provider.patch", provider().id, undefined, { retryDelaySeconds: Number(event.currentTarget.value) })}><option value="15">15 seconds</option><option value="30">30 seconds</option><option value="60">1 minute</option><option value="120">2 minutes</option><option value="300">5 minutes</option></select></section>
              <section class="am-providers-card"><div class="am-providers-section-heading"><div><h3>Multi-account routing</h3><p>Choose how Gateway-Lite selects an eligible credential.</p></div></div><label class="am-providers-strategy"><span>Account strategy</span><select value={provider().accountStrategy ?? "quota-aware"} onChange={(event) => request("provider.patch", provider().id, undefined, { accountStrategy: event.currentTarget.value })}><option value="quota-aware">Quota-aware</option><option value="round-robin">Round-robin</option><option value="least-used">Least-used</option><option value="sticky">Sticky session</option><option value="inherit">Inherit global default</option></select></label>
                <div class="am-providers-section-heading am-providers-section-toolbar"><div><h3>Connections</h3><p>{provider().accounts.length} saved account{provider().accounts.length === 1 ? "" : "s"}</p></div><div class="am-providers-actions"><button onClick={() => request("account.testAll", provider().id)}>▷ Test all</button><button onClick={() => request("account.reorder", provider().id, undefined, { ids: ordered().reverse().map((account) => account.id) })}>↕ Reorder</button><Show when={provider().id === "codebuddy-intl"}><button class="primary" onClick={() => addAccount(provider())}>Connect</button><button onClick={() => setAccountForm(!accountForm())}>＋ Manual API key</button></Show><Show when={provider().id !== "codebuddy-intl"}><button class="primary" onClick={() => addAccount(provider())}>＋ Add account</button></Show></div></div>
                <div class="am-providers-filters"><input aria-label="Search accounts" value={search()} onInput={(event) => setSearch(event.currentTarget.value)} placeholder="Search accounts"/><For each={filters}>{([key, title]) => <button classList={{ selected: filter() === key }} onClick={() => setFilter(key)}>{title}</button>}</For></div>
                <Show when={accountForm() && provider().id !== "cursor"}><div class="am-providers-add-form"><strong>{provider().id === "codebuddy-intl" ? "Add manual API key" : "Add provider account"}</strong><p>Credentials go to Gateway-Lite and are excluded from metadata files.</p><div class="am-providers-form-grid"><label>Account label (optional)<input value={label()} onInput={(event) => setLabel(event.currentTarget.value)} placeholder="OAuth Account"/></label><label>Identifier (optional)<input value={identifier()} onInput={(event) => setIdentifier(event.currentTarget.value)} placeholder="Account ID or email"/></label><label>API key<input type="password" autocomplete="new-password" value={secret()} onInput={(event) => setSecret(event.currentTarget.value)} placeholder="Paste API key"/></label><label>Priority<input inputmode="numeric" value={priority()} onInput={(event) => setPriority(event.currentTarget.value)} placeholder={`${provider().accounts.length}`}/></label></div><div class="am-providers-actions"><button onClick={() => { setAccountForm(false); setSecret("") }}>Cancel</button><button class="primary" onClick={saveAccount}>Save connection</button></div></div></Show>
            <div class="am-providers-account-list"><For each={provider().accounts.filter(accountMatches)}>{(account, index) => <div class="am-providers-account"><div class="am-providers-order"><button aria-label="Move account up" onClick={() => reorder(account.id, -1)}>⌃</button><button aria-label="Move account down" onClick={() => reorder(account.id, 1)}>⌄</button></div><i classList={{ ready: account.hasKey && account.state !== "error" && account.state !== "cooling", error: account.state === "error", cooling: account.state === "cooling" }}/><div class="am-providers-account-label"><strong>{account.identifier ? maskedIdentifier(account.identifier) : account.label}</strong><span>{account.id.slice(0, 8)} · Priority {account.priority}</span></div><span classList={{ "am-providers-status": true, "am-providers-attention": Boolean(account.waitsForUser) }}>{accountStatus(account)}</span><For each={account.lockedModels ?? []}>{(lock) => <span class="am-providers-quota am-providers-lock" title={modelLockTitle(lock, "account")}>{modelLockLabel(lock)}</span>}</For><Show when={account.quota?.remaining !== undefined && accountQuotaLabel(provider().id, account)}>{(label) => <span class="am-providers-quota">{label()}</span>}</Show><Show when={account.tier}><span class="am-providers-quota">{accountPlanLabel(provider(), account)}</span></Show><Show when={(provider().id === "github-copilot" || account.waitsForUser) && account.lastError}><span class="am-providers-model-neutral">{account.lastError}</span></Show><Show when={provider().id === "github-copilot" && account.usageWindow === undefined}><span class="am-providers-quota">Quota unavailable</span></Show><Show when={provider().id === "openai-codex" && account.quotaByModel}>{CODEX_WINDOWS.map((window) => account.quotaByModel?.[window] !== undefined ? <span class="am-providers-quota">{codexWindowLabel(window, account.quotaByModel[window], account.quotaResets?.[window])}</span> : null)}</Show>{cursorQuotaPills(provider(), account)}<Show when={provider().id === "antigravity" && account.quotaByModel}>{Object.entries(account.quotaByModel ?? {}).slice(0, 3).map(([model, remaining]) => <span class="am-providers-quota">{model} · {remaining}%</span>)}</Show><Show when={testResults()[`${provider().id}:${account.id}`]}>{(test) => <span classList={{ "am-providers-status": true, "am-providers-test-ok": test().ok, "am-providers-test-error": !test().ok }}>{test().text}</span>}</Show><button class="am-providers-toggle" aria-label={`${account.enabled ? "Disable" : "Enable"} ${account.label}`} aria-pressed={account.enabled} onClick={() => request("account.patch", provider().id, account.id, { enabled: !account.enabled })}><i classList={{ on: account.enabled }}/></button><Show when={provider().id === "grok-build" || provider().id === "openai-codex" || provider().id === "codebuddy-intl"}><button aria-label={`Sync ${account.label}`} onClick={() => request("account.sync", provider().id, account.id)}>↻ Sync</button></Show><Show when={provider().id === "grok-build" || needsReconnect(account)}><button classList={{ "am-providers-reconnect": needsReconnect(account) }} aria-label={`Reconnect ${account.label}`} onClick={() => startReconnect(provider(), account)}>Reconnect</button></Show><Show when={supportsAccountSync(provider().id)}><button aria-label={`Sync ${account.label}`} onClick={() => request("account.sync", provider().id, account.id)}>↻ Sync</button></Show><button aria-label={`Test ${account.label}`} onClick={() => request("account.test", provider().id, account.id)}>▷ Retest</button><button class="danger" aria-label={`Remove ${account.label}`} onClick={() => { if (window.confirm(`Remove ${account.label}?`)) request("account.remove", provider().id, account.id) }}>×</button></div>}</For><Show when={!provider().accounts.filter(accountMatches).length}><div class="am-providers-empty-small"><Show when={provider().accounts.length} fallback={provider().type === "local" ? "It runs on this PC, so it needs no account." : "No account yet. Add one above to use this provider."}>No accounts match this filter. <button onClick={() => { setSearch(""); setFilter("all") }}>Show all</button></Show></div></Show></div>
              </section>
              <section class="am-providers-card"><div class="am-providers-section-heading am-providers-section-toolbar"><div><h3>Available models</h3><p>{provider().models.length} model options · {provider().models.filter((model) => modelIsWorking(provider(), model)).length} working on connected accounts</p></div><div class="am-providers-actions"><button disabled={batchState().running} onClick={() => void testAllModels(provider())}><Show when={batchState().running}><span class="am-providers-spinner" aria-hidden="true"/>Testing {batchState().done}/{batchState().total}…</Show><Show when={!batchState().running}>▷ Test all models</Show></button><button onClick={() => request("models.patch", provider().id, undefined, { visibility: false })}>Hide all</button></div></div><div class="am-providers-filters"><input aria-label="Filter models" value={search()} onInput={(event) => setSearch(event.currentTarget.value)} placeholder="Filter models"/><For each={[["all", "All"], ["visible", "Visible only"], ["hidden", "Hidden only"], ["free", "Free only"], ["paid", "Paid only"], ["working", "Working only"]]}>{([key, title]) => <button classList={{ selected: modelFilter() === key }} onClick={() => setModelFilter(key)}>{title}</button>}</For></div><div class="am-providers-model-grid"><For each={visibleModels()}>{(model) => <article><strong title={model.id}>{model.name ?? model.id}</strong><code>{provider().id === "codebuddy-intl" ? `cbai/${model.id}` : model.id}</code><Show when={modelFacts(model)}>{(facts) => <span class="am-providers-model-facts">{facts()}</span>}</Show>{/* kilocode_change (CannonBolt PV-020) */}<For each={model.capabilities?.length ? model.capabilities : [model.chatEligible === false ? "Non-chat" : model.custom ? "Custom" : model.free ? "Free" : "Model"]}>{(capability) => <span class="am-providers-model-capability">{capability}</span>}</For><Show when={!testResults()[`${provider().id}:model:${model.id}`] && model.verified}><span class="am-providers-model-verified">✓ Working{model.verifiedAccountIds?.length ? ` · ${verifiedAccountLabels(provider(), model)}` : ""}</span></Show><Show when={!testResults()[`${provider().id}:model:${model.id}`] && model.verification && model.verification !== "working"}><span classList={savedVerificationClasses(model.verification)}>{savedVerificationText(model.verification)}</span></Show><Show when={testResults()[`${provider().id}:model:${model.id}`]}>{(test) => <span classList={{ "am-providers-model-verified": test().ok, "am-providers-model-failed": !test().ok && !test().neutral, "am-providers-model-neutral": !test().ok && test().neutral }}>{test().text}</span>}</Show><div><button disabled={testingModels()[modelTestKey(provider().id, model.id)]} aria-label={`Test ${model.id}`} onClick={() => void testModel(provider(), model.id)}><Show when={testingModels()[modelTestKey(provider().id, model.id)]}><span class="am-providers-spinner" aria-hidden="true"/>Testing…</Show><Show when={!testingModels()[modelTestKey(provider().id, model.id)]}>▷ Test</Show></button><button classList={{ "am-providers-agent-enabled": model.agentEnabled }} disabled={!model.verified || model.chatEligible === false} title={model.chatEligible === false ? "This model does not support Agent chat." : undefined} aria-label={`${model.agentEnabled ? "Remove from" : "Add to"} Agent ${model.id}`} onClick={() => request("models.patch", provider().id, undefined, { modelId: model.id, agentEnabled: !model.agentEnabled })}>{model.agentEnabled ? "Shown in Agent" : "Add to Agent"}</button><button aria-label={`${model.visible === false ? "Show" : "Hide"} ${model.id}`} onClick={() => request("models.patch", provider().id, undefined, { modelId: model.id, visible: model.visible === false })}>{model.visible === false ? "◌" : "◉"}</button><Show when={model.custom}><button aria-label={`Remove ${model.id}`} onClick={() => request("models.remove", provider().id, undefined, { modelId: model.id })}>×</button></Show></div></article>}</For><Show when={!visibleModels().length}><div class="am-providers-empty-small">No models are listed yet. Add a provider credential and refresh models, or add a custom model ID below.</div></Show></div><div class="am-providers-custom"><div><strong>Custom models</strong><p>Add a model ID that is not included in the upstream list.</p></div><label>Model ID<input value={customModel()} onInput={(event) => setCustomModel(event.currentTarget.value)} placeholder="e.g. cbai/custom-model"/></label><label>Display name<input value={displayName()} onInput={(event) => setDisplayName(event.currentTarget.value)} placeholder="Optional"/></label><button class="primary" onClick={() => { if (!customModel().trim()) return; request("models.add", provider().id, undefined, { id: customModel().trim(), name: displayName().trim() }); setCustomModel(""); setDisplayName("") }}>＋ Add model</button></div></section>
            </div>

              )
            }}
          </Show>
          {keyReconnectDialog()}{/* kilocode_change (CannonBolt PV-021) */}
          {wizardDialog()}{/* kilocode_change (CannonBolt PV-014): the connect wizard's own steps; a sign-in step shows in the provider's dialog */}
          <Show when={codebuddyConnect()}>
            <div class="am-codebuddy-connect-scrim" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) { setCodebuddyConnect(false); setCodebuddyWait(false) } }}>
              <section class="am-codebuddy-connect" role="dialog" aria-modal="true" aria-labelledby="cb-codebuddy-connect-title">
                <header><h2 id="cb-codebuddy-connect-title">Connect CodeBuddy Intl</h2><button aria-label="Close" onClick={() => { setCodebuddyConnect(false); setCodebuddyWait(false) }}>×</button></header>{wizardSteps()}{/* kilocode_change (CannonBolt PV-014) */}
                <p>Sign in through the CodeBuddy Intl browser flow. The account tokens are saved securely by Gateway-Lite.</p>
                <Show when={codebuddySession()} fallback={<button class="primary" disabled={busy()} onClick={startCodeBuddyAuth}>Connect</button>}>
                  {(session) => <><a class="am-codebuddy-url" href={session().verificationUrl} target="_blank" rel="noreferrer">Open CodeBuddy Intl sign-in</a><button onClick={() => void navigator.clipboard?.writeText(session().verificationUrl)}>Copy URL</button><div class="am-codebuddy-code"><span>Sign-in code</span><strong>{session().userCode}</strong><button onClick={() => void navigator.clipboard?.writeText(session().userCode)}>Copy code</button></div><div class="am-grok-wait"><Show when={codebuddyWait()}><span class="am-providers-spinner" aria-hidden="true"/>Waiting for authorization…</Show><Show when={!codebuddyWait() && codebuddyRemaining() === 0}><span>Code expired</span><button onClick={startCodeBuddyAuth}>Generate a new code</button></Show><small>{Math.floor(codebuddyRemaining() / 60)}:{String(codebuddyRemaining() % 60).padStart(2, "0")}</small></div></>}
                </Show>
                <footer><span class="am-grok-auth-note">You can also add an API key manually in the provider details.</span><button onClick={() => { setCodebuddyConnect(false); setCodebuddyWait(false) }}>Cancel</button></footer>
              </section>
            </div>
          </Show>
          <Show when={cursorConnect()}>
            <div class="am-cursor-connect-scrim" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) { setCursorConnect(false); setCursorWait(false); setCursorSession(undefined) } }}>
              <section class="am-cursor-connect" role="dialog" aria-modal="true" aria-labelledby="cb-cursor-connect-title">
                <header><h2 id="cb-cursor-connect-title">Connect Cursor</h2><button aria-label="Close" onClick={() => { setCursorConnect(false); setCursorWait(false); setCursorSession(undefined) }}>×</button></header>{wizardSteps()}{/* kilocode_change (CannonBolt PV-014) */}
                <nav class="am-grok-tabs" aria-label="Connection method"><button classList={{ active: cursorTab() === "login" }} onClick={() => setCursorTab("login")}>Login with Cursor</button><button classList={{ active: cursorTab() === "import" }} onClick={() => setCursorTab("import")}>Import token</button></nav>
                <Show when={cursorTab() === "login"}>
                  <div class="am-cursor-login-content">
                    <p>Opens Cursor’s CLI sign-in page. Approve access in your browser, then return here. No API key is required.</p>
                    <Show when={cursorSession()} fallback={<button class="primary" disabled={busy()} onClick={() => { setCursorWait(false); setCursorSession(undefined); void request("cursor.oauth.start", "cursor") }}>Login with Cursor</button>}>
                      {(session) => <><div class="am-grok-wait"><Show when={cursorWait()}><span class="am-providers-spinner" aria-hidden="true"/><strong>Waiting for authorization…</strong></Show></div><div class="am-grok-url"><a href={session().loginUrl} target="_blank" rel="noreferrer">Open Cursor CLI sign-in</a><button aria-label="Copy Cursor login URL" onClick={() => void navigator.clipboard?.writeText(session().loginUrl)}>Copy URL</button></div><Show when={!session().opened}><button disabled={busy()} onClick={() => void request("cursor.oauth.open", "cursor", undefined, { url: session().loginUrl })}>Open Cursor sign-in again</button></Show></>}
                    </Show>
                  </div>
                </Show>
                <Show when={cursorTab() === "import"}>
                  <div class="am-grok-import am-cursor-import"><p>Optional fallback for an existing Cursor session token. This is not an API key. Credentials are saved through secure storage.</p><label>Account label (optional)<input value={cursorLabel()} onInput={(event) => setCursorLabel(event.currentTarget.value)} placeholder="Cursor account"/></label><textarea aria-label="Cursor session token" value={cursorToken()} onInput={(event) => setCursorToken(event.currentTarget.value)} placeholder={'Paste access token or JSON { accessToken, refreshToken }'}/><div class="am-providers-actions"><button onClick={() => { setCursorConnect(false); setCursorToken(""); setCursorLabel("") }}>Cancel</button><button class="primary" disabled={busy() || !cursorToken().trim()} onClick={() => void request("cursor.oauth.import", "cursor", undefined, { token: cursorToken().trim(), label: cursorLabel().trim() })}>Validate and connect</button></div></div>
                </Show>
                <footer><span class="am-grok-auth-note">Cursor CLI OAuth connects your Cursor account; no API key is needed.</span><button onClick={() => { setCursorConnect(false); setCursorWait(false); setCursorSession(undefined); setCursorToken("") }}>Cancel</button></footer>
              </section>
            </div>
          </Show>
          <Show when={copilotConnect()}>
            <div class="am-copilot-connect-scrim" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) { setCopilotConnect(false); setCopilotWait(false) } }}>
              <section class="am-copilot-connect" role="dialog" aria-modal="true" aria-labelledby="cb-copilot-connect-title">
                <header><h2 id="cb-copilot-connect-title">Connect GitHub Copilot</h2><button aria-label="Close" onClick={() => { setCopilotConnect(false); setCopilotWait(false) }}>×</button></header>{wizardSteps()}{/* kilocode_change (CannonBolt PV-014) */}
                <p>GitHub device authorization keeps OAuth and Copilot session tokens inside Gateway-Lite.</p>
                <Show when={copilotSession()} fallback={<button class="primary" disabled={busy()} onClick={startCopilotAuth}>Start GitHub sign-in</button>}>
                  {(session) => <><a class="am-copilot-verification" href={session().verificationUrl} target="_blank" rel="noreferrer">Open GitHub device activation</a><div class="am-copilot-code"><strong>{session().userCode}</strong><button onClick={() => void navigator.clipboard?.writeText(session().userCode)}>Copy code</button></div><p>Enter this code on GitHub. This window will connect the account automatically.</p><div class="am-grok-wait"><Show when={copilotWait()}><span class="am-providers-spinner" aria-hidden="true"/>Waiting for authorization…</Show><Show when={!copilotWait() && copilotRemaining() === 0}><span>Code expired</span><button onClick={startCopilotAuth}>Generate a new code</button></Show><small>{Math.floor(copilotRemaining() / 60)}:{String(copilotRemaining() % 60).padStart(2, "0")}</small></div></>}
                </Show>
                <footer><span class="am-grok-auth-note">OAuth credentials are encrypted by Gateway-Lite and stored via secure credentials storage.</span><button onClick={() => { setCopilotConnect(false); setCopilotWait(false) }}>Cancel</button></footer>
              </section>
            </div>
          </Show>
          <Show when={codexConnect()}>
            <div class="am-codex-connect-scrim" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) closeCodexConnect() }}>
              <section class="am-codex-connect" role="dialog" aria-modal="true" aria-labelledby="cb-codex-connect-title">
                <header><h2 id="cb-codex-connect-title">Connect OpenAI Codex</h2><button aria-label="Close" onClick={closeCodexConnect}>×</button></header>{wizardSteps()}{/* kilocode_change (CannonBolt PV-014) */}
                <nav class="am-grok-tabs" aria-label="Connection method"><button classList={{ active: codexTab() === "browser" }} onClick={() => selectCodexTab("browser")}>Browser login</button><button classList={{ active: codexTab() === "import" }} onClick={() => selectCodexTab("import")}>Import auth.json</button></nav>
                <Show when={codexTab() === "browser" && !codexWait() && !codexSession()}><div class="am-grok-device"><p>Sign in with your ChatGPT account. OpenAI's sign-in page opens in your browser, and CannonBolt waits for it on this computer.</p><div class="am-providers-actions"><button onClick={closeCodexConnect}>Cancel</button><button class="primary" disabled={busy()} onClick={startCodexAuth}>Sign in with OpenAI</button></div></div></Show>
                <Show when={codexTab() === "browser" && (codexWait() || codexSession())}><div class="am-codex-wait"><span class="am-antigravity-spinner" aria-hidden="true"/><strong>Waiting for authorization</strong><p>Complete authorization in popup.</p><Show when={codexSession()?.authorizationUrl}><div class="am-grok-url"><a href={codexSession()?.authorizationUrl} target="_blank" rel="noreferrer">Open OpenAI authorization</a><button onClick={() => void navigator.clipboard?.writeText(codexSession()?.authorizationUrl ?? "")}>Copy URL</button></div></Show><label>Popup blocked? Enter URL manually<input aria-label="OAuth callback URL" value={codexCallback()} onInput={(event) => setCodexCallback(event.currentTarget.value)} placeholder="Paste the redirected callback URL" /></label><div class="am-providers-actions"><button onClick={closeCodexConnect}>Cancel</button><button class="primary" disabled={busy() || !codexCallback().trim()} onClick={submitCodexCallback}>Complete authorization</button></div></div></Show>
                <Show when={codexTab() === "import"}><div class="am-grok-import"><p>Import the full <code>~/.codex/auth.json</code> contents. Tokens are saved through secure storage.</p><button onClick={() => request("codex.auth.discover")}>Import from ~/.codex/auth.json</button><textarea aria-label="Codex auth.json contents" value={codexAuthJson()} onInput={(event) => setCodexAuthJson(event.currentTarget.value)} placeholder={'{"tokens":{"access_token":"…","refresh_token":"…"}}'} /><div class="am-providers-actions"><button onClick={closeCodexConnect}>Cancel</button><button class="primary" disabled={busy()} onClick={() => void importCodexAuth()}>Save connection</button></div></div></Show>
                <footer><span class="am-grok-auth-note">OpenAI Codex uses OAuth with PKCE. Existing Codex CLI credentials can be imported.</span><button onClick={closeCodexConnect}>Cancel</button></footer>
              </section>
            </div>
          </Show>
          <Show when={antigravityWait()}>
            <div class="am-antigravity-connect-scrim" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) { setAntigravityWait(false); setAntigravitySession(undefined) } }}>
              <section class="am-antigravity-connect" role="dialog" aria-modal="true" aria-labelledby="cb-antigravity-connect-title">
                <button class="am-antigravity-close" aria-label="Close" onClick={() => { setAntigravityWait(false); setAntigravitySession(undefined) }}>×</button>
                <span class="am-antigravity-spinner" aria-hidden="true" />
                <h2 id="cb-antigravity-connect-title">Waiting for authorization</h2>{wizardSteps()}{/* kilocode_change (CannonBolt PV-014) */}
                <p>Complete authorization in the Google sign-in popup.</p>
                <Show when={antigravitySession()?.authorizationUrl}><div class="am-antigravity-url"><a href={antigravitySession()?.authorizationUrl} target="_blank" rel="noreferrer">Open Google authorization</a><button onClick={() => void navigator.clipboard?.writeText(antigravitySession()?.authorizationUrl ?? "")}>Copy URL</button></div></Show>
                <label>Popup blocked? Enter URL manually<input aria-label="OAuth callback URL" value={antigravityCallback()} onInput={(event) => setAntigravityCallback(event.currentTarget.value)} placeholder="Paste the redirected callback URL" /></label>
                <div class="am-providers-actions"><button onClick={() => { setAntigravityWait(false); setAntigravitySession(undefined) }}>Cancel</button><button class="primary" disabled={busy() || !antigravityCallback().trim()} onClick={submitAntigravityCallback}>Complete authorization</button></div>
              </section>
            </div>
          </Show>
          <Show when={grokConnect()}>
            <div class="am-grok-connect-scrim" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) { setGrokConnect(false); setDeviceWait(false) } }}>
              <section class="am-grok-connect" role="dialog" aria-modal="true" aria-labelledby="cb-grok-connect-title">
                <header><h2 id="cb-grok-connect-title">Connect Grok Build</h2><button aria-label="Close" onClick={() => { setGrokConnect(false); setDeviceWait(false) }}>×</button></header>{wizardSteps()}{/* kilocode_change (CannonBolt PV-014) */}
                <nav class="am-grok-tabs" aria-label="Connection method"><button classList={{ active: grokTab() === "device" }} onClick={() => selectGrokTab("device")}>Device Code</button><button classList={{ active: grokTab() === "browser" }} onClick={() => selectGrokTab("browser")}>Browser Login</button><button classList={{ active: grokTab() === "import" }} onClick={() => selectGrokTab("import")}>Import auth.json</button></nav>
                <Show when={grokTab() === "device"}>
                  <div class="am-grok-device"><p>Use the Grok Build device-code flow. If xAI displays “Request could not be verified,” return here and use Browser Login instead.</p><Show when={deviceSession()?.flow === "device" ? deviceSession() : undefined} fallback={<button class="primary" disabled={busy()} onClick={() => void startGrokAuth(false)}>Generate device code</button>}>
                    {(session) => <><span class="am-grok-label">Verification URL</span><div class="am-grok-url"><a href={session().verificationUrl} target="_blank" rel="noreferrer">{session().verificationUrl}</a><button aria-label="Copy verification URL" onClick={() => void navigator.clipboard?.writeText(session().verificationUrl)}>▢</button></div><div class="am-grok-code"><span>Your code</span><strong>{session().userCode ?? ""}</strong><button aria-label="Copy user code" onClick={() => void navigator.clipboard?.writeText(session().userCode ?? "")}>▢</button><small>{Math.floor(deviceRemaining() / 60)}:{String(deviceRemaining() % 60).padStart(2, "0")}</small></div><div class="am-grok-wait"><Show when={deviceWait()}><span class="am-providers-spinner" aria-hidden="true"/>Waiting for authorization…</Show><Show when={!deviceWait() && deviceRemaining() === 0}><span>Code expired</span><button onClick={() => void startGrokAuth(false)}>Generate a new code</button></Show></div></>}
                  </Show></div>
                </Show>
                <Show when={grokTab() === "browser"}><div class="am-grok-device"><p>Browser login requests the required <code>api:access</code> permission for Grok Build model inference. If xAI shows “Enter this code to finish signing in,” paste that code below.</p><Show when={!deviceSession() || deviceSession()?.flow !== "browser"}><button class="primary" disabled={busy()} onClick={() => void startGrokAuth(true)}>Sign in with Grok Build</button></Show><Show when={deviceSession()?.flow === "browser"}><Show when={deviceWait()}><div class="am-grok-wait"><span class="am-providers-spinner" aria-hidden="true"/>Waiting for authorization… <small>{Math.floor(deviceRemaining() / 60)}:{String(deviceRemaining() % 60).padStart(2, "0")}</small></div></Show><label class="am-grok-label" for="cb-grok-browser-code">Code from xAI</label><input id="cb-grok-browser-code" autocomplete="one-time-code" value={browserCode()} onInput={(event) => setBrowserCode(event.currentTarget.value)} placeholder="Paste the code shown in your browser"/><button class="primary" disabled={busy() || !browserCode().trim()} onClick={() => void completeBrowserCode()}>Complete sign-in and connect</button><button disabled={busy()} onClick={() => void request("grok.browser.open", "grok-build", undefined, { url: deviceSession()!.verificationUrl })}>Open sign-in page again</button></Show></div></Show>
                <Show when={grokTab() === "import"}><div class="am-grok-import"><p>Paste the full contents of <code>~/.grok/auth.json</code>, including both the access key and <code>refresh_token</code>. The credential is saved through secure storage.</p><button onClick={() => request("grok.auth.discover")}>Import from ~/.grok/auth.json</button><textarea aria-label="Full auth.json contents" value={authJson()} onInput={(event) => setAuthJson(event.currentTarget.value)} placeholder={'{"https://auth.x.ai:clientId": {"key": "…", "refresh_token": "…"}}'} /><div class="am-providers-actions"><button onClick={() => setGrokConnect(false)}>Cancel</button><button class="primary" disabled={busy()} onClick={() => void importGrokAuth()}>Save connection</button></div></div></Show>
                <footer><span class="am-grok-auth-note">Grok Build connects through OAuth. Import the full auth.json to keep refresh credentials.</span><button onClick={() => { setGrokConnect(false); setDeviceWait(false) }}>Cancel</button></footer>
              </section>
            </div>
          </Show>
        </div>
  )
  // Inside the Control Center the sheet supplies the frame, the title and Escape.
  if (props.embedded) return <div class="am-providers-embedded">{body()}</div>
  return (
    <div class="am-providers-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) props.onClose() }}>
      <section class="am-providers-dialog" role="dialog" aria-modal="true" aria-labelledby="cb-providers-title">
        <header class="am-providers-header">
          <div><h1 id="cb-providers-title">Providers</h1><p>Manage provider access, account routing, and models.</p></div>
          <button class="am-providers-close" aria-label="Close providers" title="Close" onClick={props.onClose}>×</button>
        </header>
        {body()}
      </section>
    </div>
  )
}

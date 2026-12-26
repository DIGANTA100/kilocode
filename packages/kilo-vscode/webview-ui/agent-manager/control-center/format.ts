/** Display helpers shared by the Control Center panels. Pure, so they are unit tested. */
import { attentionText, formatWait } from "../provider-health" // kilocode_change (CannonBolt PV-021)
import type { ComboStrategy, GatewayProvider, StepPreview, StepStatus, UsageRange } from "./types"

const compact = new Intl.NumberFormat("en", { notation: "compact", maximumFractionDigits: 1 })
const whole = new Intl.NumberFormat("en")

/** 950 → "950", 12_400 → "12.4K", 3_100_000 → "3.1M". */
export function formatCount(value: number): string {
  if (!Number.isFinite(value) || value <= 0) return "0"
  return value < 10_000 ? whole.format(Math.round(value)) : compact.format(value)
}

/** A 0..1 ratio as a percentage with at most one decimal: 0.5 → "50%", 0.987 → "98.7%". */
export function formatPercent(ratio: number): string {
  if (!Number.isFinite(ratio) || ratio <= 0) return "0%"
  if (ratio >= 1) return "100%"
  const value = Math.round(ratio * 1000) / 10
  // Never round a partial success up to a perfect score or a few requests down to nothing.
  if (value >= 100) return "99.9%"
  if (value <= 0) return "0.1%"
  return `${Number.isInteger(value) ? value.toFixed(0) : value.toFixed(1)}%`
}

/**
 * GW-048: of the tokens in, the share a provider read from its prompt cache (0..1). Undefined when
 * no hit was reported, so the Usage view says nothing rather than "0% cached".
 */
export function cachedShare(cached: number | undefined, tokensIn: number): number | undefined {
  if (cached === undefined || !Number.isFinite(cached) || cached <= 0) return undefined
  if (!Number.isFinite(tokensIn) || tokensIn <= 0) return undefined
  return Math.min(1, cached / tokensIn)
}

/** GW-048: 64 of 100 tokens in from the prompt cache → "64 cached (64%)"; undefined without a hit. */
export function cachedNote(cached: number | undefined, tokensIn: number): string | undefined {
  const share = cachedShare(cached, tokensIn)
  return share === undefined ? undefined : `${formatCount(cached ?? 0)} cached (${formatPercent(share)})`
}

/** 0 → "—", 840 → "840 ms", 1_520 → "1.52 s", 64_000 → "1 min 4 s". */
export function formatLatency(ms: number | undefined): string {
  if (ms === undefined || !Number.isFinite(ms) || ms <= 0) return "—"
  if (ms < 1000) return `${Math.round(ms)} ms`
  if (ms < 10_000) return `${(ms / 1000).toFixed(2)} s`
  if (ms < 60_000) return `${(ms / 1000).toFixed(1)} s`
  const minutes = Math.floor(ms / 60_000)
  const seconds = Math.round((ms % 60_000) / 1000)
  return seconds ? `${minutes} min ${seconds} s` : `${minutes} min`
}

/** "just now", "12 min ago", "3 h ago", "2 d ago", then the date. */
export function formatRelative(iso: string | undefined, now = Date.now()): string {
  if (!iso) return "Never"
  const time = Date.parse(iso)
  if (!Number.isFinite(time)) return "Never"
  const seconds = Math.max(0, Math.round((now - time) / 1000))
  if (seconds < 45) return "just now"
  const minutes = Math.round(seconds / 60)
  if (minutes < 60) return `${minutes} min ago`
  const hours = Math.round(minutes / 60)
  if (hours < 24) return `${hours} h ago`
  const days = Math.round(hours / 24)
  if (days < 14) return `${days} d ago`
  return new Date(time).toLocaleDateString("en", { month: "short", day: "numeric" })
}

/** Clock time of a request in the log: "14:05:09". */
export function formatClock(iso: string): string {
  const date = new Date(iso)
  if (!Number.isFinite(date.getTime())) return ""
  const pad = (value: number) => String(value).padStart(2, "0")
  return `${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`
}

/** Axis label for a usage point: the hour for `YYYY-MM-DDTHH`, the date for `YYYY-MM-DD`. */
export function pointLabel(at: string): string {
  const hour = /T(\d{2})$/.exec(at)?.[1]
  if (hour) return `${hour}:00`
  const [year, month, day] = at.split("-").map(Number)
  if (!year || !month || !day) return at
  return new Date(year, month - 1, day).toLocaleDateString("en", { month: "short", day: "numeric" })
}

export const rangeOptions: Array<{ id: UsageRange; label: string; title: string }> = [
  { id: "24h", label: "24H", title: "Last 24 hours" },
  { id: "7d", label: "7D", title: "Last 7 days" },
  { id: "30d", label: "30D", title: "Last 30 days" },
  { id: "90d", label: "90D", title: "Last 90 days" },
]

export const rangeTitle = (range: UsageRange) => rangeOptions.find((option) => option.id === range)?.title ?? range

export const strategies: Array<{ id: ComboStrategy; label: string; summary: string }> = [
  { id: "priority", label: "Priority", summary: "Tries the steps in order and falls back down the list when one fails." },
  { id: "round-robin", label: "Round robin", summary: "Rotates the first step on every request to spread load evenly." },
  { id: "weighted", label: "Weighted", summary: "Splits first attempts by the weights you set; the rest stay as fallbacks." },
  { id: "quota-aware", label: "Quota aware", summary: "Starts with the step whose accounts have the most quota left." },
  { id: "fastest", label: "Fastest", summary: "Starts with the step that has answered fastest recently." },
]

export const strategyLabel = (strategy: ComboStrategy) => strategies.find((item) => item.id === strategy)?.label ?? strategy

const statusLabels: Record<StepStatus, string> = {
  ready: "Ready",
  cooling: "Cooling down",
  error: "Needs attention",
  "no-account": "No account",
  "no-model": "No model",
  "provider-off": "Provider off",
  "missing-provider": "Provider removed",
  duplicate: "Duplicate",
  resting: "Provider resting",
  locked: "Model locked",
}

export const stepStatusLabel = (status: StepStatus) => statusLabels[status] ?? status

/** Accounts of a step that would take the next request: ready, and the step's model not locked there. */
export const readyAccountCount = (step: StepPreview) =>
  step.accounts.filter((account) => account.state === "ready" && !account.modelLock).length

/** A ready step whose model is locked on some of its accounts says where, and for how long. */
export function stepLockNote(step: StepPreview): string | undefined {
  const locked = step.accounts.filter((account) => account.modelLock)
  if (!locked.length) return undefined
  return locked
    .map(
      (account) =>
        `Locked on ${account.label} for ${formatWait(account.modelLock!.secondsLeft)}: ${account.modelLock!.reason}`,
    )
    .join(" · ")
}

export type Tone = "good" | "warn" | "bad" | "muted"

/** Ready steps are good, recoverable ones a warning, broken ones bad; duplicates add nothing. */
export function stepTone(status: StepStatus): Tone {
  if (status === "ready") return "good"
  if (status === "cooling" || status === "error" || status === "resting" || status === "locked") return "warn"
  if (status === "duplicate") return "muted"
  return "bad"
}

/** How a success rate reads at a glance. */
export function rateTone(ratio: number, requests: number): Tone {
  if (requests === 0) return "muted"
  if (ratio >= 0.95) return "good"
  if (ratio >= 0.8) return "warn"
  return "bad"
}

/** The model id agents use to select a combo. */
export const comboModelId = (id: string) => `cannonbolt/${id}`

export type GatewayState = "checking" | "online" | "idle" | "offline" | "attention" // kilocode_change (CannonBolt PV-021): attention

/**
 * One line on Gateway-Lite for the sidebar: whether it answers and what is connected.
 * `providers` is undefined until the first answer; `failed` means the last request failed.
 */
export function gatewayStatus(
  providers: (Pick<GatewayProvider, "accounts"> & { enabled?: boolean })[] | undefined, // kilocode_change (CannonBolt PV-021)
  failed: boolean,
): { state: GatewayState; text: string } {
  if (failed) return { state: "offline", text: "Not answering yet" }
  if (!providers) return { state: "checking", text: "Checking…" }
  // kilocode_change start (CannonBolt PV-021): an account that waits for you comes first
  const waiting = attentionText(providers)
  if (waiting) return { state: "attention", text: waiting }
  // kilocode_change end
  const accounts = providers.map((provider) => provider.accounts.filter((account) => account.enabled && account.hasKey).length)
  const linked = accounts.filter((count) => count > 0).length
  const total = accounts.reduce((sum, count) => sum + count, 0)
  if (!linked) return { state: "idle", text: "No provider connected" }
  const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? "" : "s"}`
  return { state: "online", text: `${plural(linked, "provider")} · ${plural(total, "account")}` }
}

/** Splits a usage row id into its parts: `provider/model`, `provider:account`, `combo#step`. */
export function rowParts(id: string, kind: "model" | "account" | "step"): [string, string] {
  const separator = kind === "model" ? "/" : kind === "account" ? ":" : "#"
  const at = id.indexOf(separator)
  return at < 0 ? [id, ""] : [id.slice(0, at), id.slice(at + 1)]
}

/** "3 secrets masked", with the kinds for its tooltip: "2 GitHub token, 1 password" (SC-009). */
export function maskedNote(masked: { kind: string; count: number }[] | undefined) {
  const entries = (masked ?? []).filter((entry) => entry.count > 0)
  const total = entries.reduce((sum, entry) => sum + entry.count, 0)
  if (!total) return undefined
  return {
    text: `${formatCount(total)} ${total === 1 ? "secret" : "secrets"} masked`,
    kinds: entries.map((entry) => `${formatCount(entry.count)} ${entry.kind}`).join(", "),
  }
}

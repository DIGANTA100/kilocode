/**
 * Shapes the Gateway-Lite admin API returns to the Control Center. They mirror the
 * gateway's own types (cannonbolt-gateway/src) and list only what the UI reads.
 */

import type { AttentionReason } from "../provider-health" // kilocode_change (CannonBolt PV-021)

export type ComboStrategy = "priority" | "round-robin" | "weighted" | "quota-aware" | "fastest"
export type ToolGrade = "A" | "B" | "C"

export interface ComboRequirements {
  /** true: any tool-calling model; a grade: at least that grade. */
  tools?: boolean | ToolGrade
  vision?: boolean
  contextK?: number
}

export interface ComboStep {
  provider: string
  model?: string
  pattern?: string
  accountIds?: string[]
  requires?: ComboRequirements
  /** Relative share of first attempts under the weighted strategy (0 = fallback only). */
  weight?: number
}

export interface Combo {
  id: string
  name: string
  description?: string
  /** Turned-off combos keep their definition but are not offered to agents. */
  enabled?: boolean
  strategy: ComboStrategy
  steps: ComboStep[]
  /**
   * A 403 rests the account for a while and the request moves on, instead of stopping and marking the
   * account banned (GW-013). Off by default: a 403 usually means a banned or refused key (GW-043).
   */
  failoverOn403?: boolean
  /** Answer a request the combo already answered from Gateway-Lite's response cache (GW-018). Off by default. */
  cache?: boolean
}

export type UsageRange = "24h" | "7d" | "30d" | "90d"

export interface ComboStats {
  id: string
  range: UsageRange
  requests: number
  successRate: number
  failoverRate: number
  avgLatencyMs: number
  tokensIn: number
  tokensOut: number
  /** Which steps answered, by share of the combo's successful requests. */
  servedBy: Array<{ step: number; requests: number; share: number }>
  /** The step the next request starts with, when the strategy keeps one. */
  activeStep?: number
  lastUsedAt?: string
}

export type StepStatus =
  | "ready"
  | "cooling"
  | "error"
  | "no-account"
  | "no-model"
  | "provider-off"
  | "missing-provider"
  | "duplicate"
  /** The provider rests: its breaker opened, or a limit its accounts share was reached. */
  | "resting"
  /** The step's model is locked on every account that would serve it. */
  | "locked"

export interface StepAccountPreview {
  id: string
  label: string
  state: "ready" | "cooling" | "needs-key" | "error"
  cooldownSecondsLeft?: number
  /** The step's model is locked on this account. */
  modelLock?: { model: string; reason: string; secondsLeft: number }
}

export interface StepPreview {
  index: number
  provider: string
  providerName: string
  model?: string
  status: StepStatus
  reason?: string
  accounts: StepAccountPreview[]
  share?: number
}

export interface RoutePreview {
  step: number
  provider: string
  model: string
  account?: string
}

export interface ComboPreview {
  id: string
  strategy: ComboStrategy
  steps: StepPreview[]
  /** What the next request would try, in order. */
  order: RoutePreview[]
  /** The first step changes from request to request. */
  varies: boolean
}

export interface StepTestResult {
  index: number
  provider: string
  providerName: string
  model?: string
  account?: string
  result: "passed" | "failed" | "skipped"
  status?: number
  latencyMs?: number
  reply?: string
  reason?: string
}

export interface ComboTestResult {
  id: string
  ok: boolean
  steps: StepTestResult[]
}

export interface UsageRow {
  id: string
  requests: number
  successes: number
  failures: number
  successRate: number
  tokensIn: number
  tokensOut: number
  /** Of tokensIn, the prompt tokens providers read from their prompt caches (IQ-011; older gateways leave it out). */
  cachedTokensIn?: number
  failovers: number
  failoverRate: number
  avgLatencyMs: number
  share: number
  // kilocode_change start (CannonBolt GW-026)
  /** USD spent, and the answers whose price is not known (GW-026; older gateways leave them out). */
  costUsd?: number
  unpriced?: number
  // kilocode_change end
}

export interface UsagePoint {
  /** `YYYY-MM-DDTHH` for the 24 hour range, `YYYY-MM-DD` otherwise, in local time. */
  at: string
  requests: number
  failures: number
  tokensIn: number
  tokensOut: number
  costUsd?: number // kilocode_change (CannonBolt GW-026): USD
}

export interface UsageSummary {
  range: UsageRange
  from: string
  to: string
  totals: {
    requests: number
    successes: number
    failures: number
    successRate: number
    tokensIn: number
    tokensOut: number
    failovers: number
    failoverRate: number
    avgLatencyMs: number
    p50LatencyMs: number
    p95LatencyMs: number
    estimatedShare: number
    tokensSaved: number
    /** Requests answered from the response cache, and the tokens they did not spend (GW-018; older gateways leave them out). */
    cacheHits?: number
    cacheSavedTokens?: number
    /** Of tokensIn, the prompt tokens providers read from their prompt caches (IQ-011; older gateways leave it out). */
    cachedTokensIn?: number
    // kilocode_change start (CannonBolt GW-026)
    /** USD spent, and the answers whose price is not known (GW-026; older gateways leave them out). */
    costUsd?: number
    unpriced?: number
    // kilocode_change end
  }
  series: UsagePoint[]
  byProvider: UsageRow[]
  byModel: UsageRow[]
  byCombo: UsageRow[]
  byComboStep: UsageRow[]
  byAccount: UsageRow[]
  /** False when Gateway-Lite runs with usage recording switched off (`CANNONBOLT_USAGE_LEDGER=0`). */
  recording?: boolean
}

export interface UsageEvent {
  id: string
  at: string
  requested: string
  combo?: string
  step?: number
  provider?: string
  model?: string
  account?: string
  status: number
  ok: boolean
  latencyMs: number
  ttftMs?: number
  tokensIn: number
  tokensOut: number
  estimated: boolean
  /** Of tokensIn, the prompt tokens the provider read from its prompt cache, when it said (IQ-011). */
  cachedTokensIn?: number
  failovers: number
  tokensSaved?: number
  stream: boolean
  error?: string
  cancelled?: boolean
  /** Answered from the response cache: no provider was asked (GW-018). */
  cached?: boolean
  cacheSavedTokens?: number
  /** The kinds of secrets kept out of this prompt and how many different ones there were (SC-009). */
  masked?: MaskedSecret[]
  // kilocode_change start (CannonBolt GW-026)
  /** What the answer cost in USD; `unpriced` when it may have cost money and the price is not known. */
  costUsd?: number
  unpriced?: boolean
  // kilocode_change end
}

export interface MaskedSecret {
  kind: string
  count: number
}

/** `GET /admin/privacy` (SC-009). */
export interface PrivacySettings {
  maskSecrets: boolean
}

/** `GET /admin/strict` (IQ-018). */
export interface StrictSettings {
  strictModel: boolean
}

export interface GatewayAccount {
  id: string
  label: string
  enabled: boolean
  hasKey: boolean
  state?: string
  cooldownSecondsLeft?: number
  /** The account can't be used until you act: signed out, banned, out of credit or its provider closed. */
  waitsForUser?: AttentionReason // kilocode_change (CannonBolt PV-021)
}

export interface GatewayModel {
  id: string
  name?: string
  visible?: boolean
  verified?: boolean
  agentEnabled?: boolean
  chatEligible?: boolean
  vision?: boolean
  free?: boolean
}

export interface GatewayProvider {
  id: string
  friendlyName: string
  /** "local" for a model runtime on this PC, which needs no account. */
  type?: string
  enabled: boolean
  accounts: GatewayAccount[]
  models: GatewayModel[]
}

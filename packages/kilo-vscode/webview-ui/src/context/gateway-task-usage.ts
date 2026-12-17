// kilocode_change - new file (CannonBolt AG-017): a session's Gateway-Lite totals for the session header
import type { SessionModelUsage } from "../types/messages"

/** Gateway-Lite sums at most this many task ids in one request. */
export const MAX_TASK_IDS = 100

/** `GET /admin/usage/task`: what a session and its subagents (one X-CB-Task each) used, summed. */
export interface GatewayTaskUsage {
  recording: boolean
  tasks: string[]
  found: string[]
  first: string | null
  last: string | null
  requests: number
  successes: number
  failures: number
  cancelled: number
  tokensIn: number
  tokensOut: number
  estimated: number
  tokensSaved: number
  failovers: number
  /** Answered requests per `provider/model` behind Gateway-Lite. */
  models: Record<string, number>
}

/**
 * Whether Gateway-Lite served any of the session's requests. The agent reaches it through the
 * "cannonbolt" provider, or through "kilo" when no Kilo account is signed in, so its own ledger
 * is what tells.
 */
export function hasGatewayUsage(usage: GatewayTaskUsage | undefined): usage is GatewayTaskUsage {
  return Boolean(usage && usage.found.length > 0 && usage.requests > 0)
}

/**
 * The task ids to ask Gateway-Lite for: every session the header's totals cover (the session
 * and its subagents, as the engine's model usage lists them), the open session first.
 */
export function gatewayTaskIds(sessionID: string, usage: SessionModelUsage | undefined): string[] {
  const ids = [sessionID, ...(usage?.sessionIDs ?? [])].filter((id) => typeof id === "string" && id.length > 0)
  return [...new Set(ids)].slice(0, MAX_TASK_IDS)
}

const plural = (value: number, one: string, many: string, count: (value: number) => string) =>
  `${count(value)} ${value === 1 ? one : many}`

/** The header's lines for the session's Gateway-Lite totals. */
export function gatewayUsageLines(usage: GatewayTaskUsage, count: (value: number) => string) {
  const requests = [plural(usage.requests, "request", "requests", count)]
  if (usage.failures > 0) requests.push(`${count(usage.failures)} failed`)
  if (usage.cancelled > 0) requests.push(`${count(usage.cancelled)} stopped`)
  if (usage.failovers > 0) requests.push(plural(usage.failovers, "failover", "failovers", count))
  const tokens = [`In ${count(usage.tokensIn)}`, `Out ${count(usage.tokensOut)}`]
  if (usage.tokensSaved > 0) tokens.push(`Saved ${count(usage.tokensSaved)}`)
  const models = Object.entries(usage.models)
    .map(([id, served]) => ({ id, served: plural(served, "answer", "answers", count), value: served }))
    .sort((a, b) => b.value - a.value || a.id.localeCompare(b.id))
    .map(({ id, served }) => ({ id, served }))
  const notes: string[] = []
  if (usage.estimated > 0) notes.push("Some token counts are estimated: the provider reported none.")
  if (!usage.recording) notes.push("The usage ledger is turned off, so new requests are not counted.")
  return { requests: requests.join(" · "), tokens: tokens.join(" · "), models, notes }
}

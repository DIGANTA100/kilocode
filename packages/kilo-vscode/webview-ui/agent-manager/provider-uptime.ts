// kilocode_change - new file (CannonBolt GW-035): each provider's last 24 hours, in words
import { formatLatency, formatPercent, rateTone, type Tone } from "./control-center/format"
import { breakerNotice, type ProviderBreaker } from "./provider-health"

export interface UptimeHour {
  /** The hour it starts, local time: `YYYY-MM-DDTHH`. */
  at: string
  ok: number
  failed: number
}

/** One provider in /admin/usage/health. Every attempt counts, also one a request then moved on from. */
export interface ProviderUptime {
  attempts: number
  failed: number
  successRate: number
  /** Absent when it answered nothing. */
  p50LatencyMs?: number
  p95LatencyMs?: number
  hours: UptimeHour[]
  breaker?: ProviderBreaker
}

export interface UptimeReport {
  /** False when the usage ledger is off: then nothing is counted. */
  recording: boolean
  providers: Record<string, ProviderUptime>
}

const requests = (count: number) => `${count} request${count === 1 ? "" : "s"}`

/** "49 of 50 requests answered in the last 24 hours." */
export const answeredNote = (uptime: Pick<ProviderUptime, "attempts" | "failed">) =>
  `${uptime.attempts - uptime.failed} of ${requests(uptime.attempts)} answered in the last 24 hours.`

export const P50_NOTE =
  "Half of the answers took no longer than this, from sending the request to the end of the answer."
export const P95_NOTE = "95 of 100 answers took no longer than this."

export interface UptimeState {
  tone: Tone
  text: string
  detail?: string
}

/** The provider's breaker in a few words: ready, resting, trying again, or failing. */
export function uptimeState(breaker: ProviderBreaker | undefined): UptimeState {
  const notice = breakerNotice(breaker)
  if (!notice) return { tone: "good", text: "Ready" }
  return { tone: notice.tone, text: notice.title, detail: notice.detail }
}

/** The line on a provider's card; nothing for a provider that was not asked and can't be. */
export function uptimeLine(
  uptime: ProviderUptime | undefined,
  breaker: ProviderBreaker | undefined,
  usable: boolean,
): { tone: Tone; text: string; title: string } | undefined {
  const state = uptimeState(breaker)
  const resting = state.tone === "warn" ? state : undefined
  if (!uptime?.attempts) {
    if (resting) return { tone: "warn", text: resting.text, title: resting.detail ?? "" }
    return usable
      ? { tone: "muted", text: "No requests in 24 h", title: "No request went to this provider in the last 24 hours." }
      : undefined
  }
  const times = uptime.p50LatencyMs
    ? ` · p50 ${formatLatency(uptime.p50LatencyMs)} · p95 ${formatLatency(uptime.p95LatencyMs)}`
    : ""
  return {
    tone: resting ? "warn" : rateTone(uptime.successRate, uptime.attempts),
    text: `${resting ? `${resting.text} · ` : ""}${formatPercent(uptime.successRate)} answered${times}`,
    title: [resting?.detail, answeredNote(uptime), times ? `p50: ${P50_NOTE} p95: ${P95_NOTE}` : undefined]
      .filter(Boolean)
      .join(" "),
  }
}

/** One hour of the strip: its tone, and what it says when pointed at. */
export function hourLabel(hour: UptimeHour): { tone: Tone; title: string } {
  const total = hour.ok + hour.failed
  const start = `${hour.at.slice(11, 13)}:00`
  if (!total) return { tone: "muted", title: `${start} · no requests` }
  const failed = hour.failed ? `, ${hour.failed} failed` : ""
  return { tone: rateTone(hour.ok / total, total), title: `${start} · ${requests(total)}${failed}` }
}

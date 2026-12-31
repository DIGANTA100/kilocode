// kilocode_change - new file (CannonBolt GW-042): how Providers shows what Gateway-Lite benched (GW-013)

/** A model Gateway-Lite does not send to one account (or to the provider's own key) for a while. */
export interface ModelLock {
  model: string
  /** Why, in a few plain words with the status code. */
  reason: string
  secondsLeft: number
}

/** The provider's breaker, from /admin/providers. */
export interface ProviderBreaker {
  state: "ready" | "resting" | "trial"
  failuresInRow: number
  threshold: number
  reason?: string
  secondsLeft?: number
  sharedLimit?: { reason: string; secondsLeft: number }
}

export type AttentionReason = "banned" | "expired" | "out-of-credit" | "retired" | "no-key" // kilocode_change (CannonBolt PV-021, GW-038): retired, no-key

export interface AccountHealth {
  enabled?: boolean
  hasKey: boolean
  state?: string
  cooldownSecondsLeft?: number
  lastError?: string
  waitsForUser?: AttentionReason
}

export type AccountFilter = "all" | "active" | "error" | "banned" | "exhausted"

/** A wait as a person reads it: "45 s", "15 min", "1 h 5 min". */
export function formatWait(seconds: number): string {
  const whole = Math.max(0, Math.ceil(seconds))
  if (whole < 60) return `${whole} s`
  const minutes = Math.ceil(whole / 60)
  if (minutes < 60) return `${minutes} min`
  const hours = Math.floor(minutes / 60)
  const rest = minutes % 60
  return rest ? `${hours} h ${rest} min` : `${hours} h`
}

export interface BreakerNotice {
  tone: "warn" | "muted"
  title: string
  detail: string
}

const MOVE_ON = "Nothing is sent to it until then; combos move on to their next step."

/** What Providers says about a provider's breaker and shared limit; nothing while all is well. */
export function breakerNotice(breaker: ProviderBreaker | undefined): BreakerNotice | undefined {
  if (!breaker) return undefined
  if (breaker.sharedLimit) {
    return {
      tone: "warn",
      title: `Resting · back in ${formatWait(breaker.sharedLimit.secondsLeft)}`,
      detail: `A limit all its accounts share was reached (${breaker.sharedLimit.reason}). ${MOVE_ON}`,
    }
  }
  const last = breaker.reason ? ` (last: ${breaker.reason})` : ""
  if (breaker.state === "resting") {
    return {
      tone: "warn",
      title: `Resting · back in ${formatWait(breaker.secondsLeft ?? 0)}`,
      detail: `It failed several times in a row${last}. ${MOVE_ON}`,
    }
  }
  if (breaker.state === "trial") {
    return {
      tone: "warn",
      title: "Trying again",
      detail: `The wait is over: the next request tests it${last}. If that fails too, it rests again at once, for longer.`,
    }
  }
  if (breaker.failuresInRow > 0) {
    return {
      tone: "muted",
      title: `${breaker.failuresInRow} of ${breaker.threshold} failures in a row`,
      detail: `Server errors, dropped connections or timeouts${last}. At ${breaker.threshold} it rests for a while; any other answer starts the count again.`,
    }
  }
  return undefined
}

/** A locked model as a short pill. */
export const modelLockLabel = (lock: ModelLock) => `${lock.model} locked · ${formatWait(lock.secondsLeft)}`

/** The pill's tooltip: why, for how long, and what is not affected. */
export function modelLockTitle(lock: ModelLock, scope: "account" | "provider"): string {
  const where = scope === "account" ? "this account" : "this provider's own key"
  const others =
    scope === "account"
      ? "Its other models and the other accounts are not affected."
      : "Its other models are not affected."
  return `${lock.model} is not sent to ${where} for ${formatWait(lock.secondsLeft)}: ${lock.reason}. ${others} A passing test of the model ends it.`
}

const attentionLabels: Record<AttentionReason, string> = {
  banned: "Banned",
  expired: "Signed out",
  "out-of-credit": "Out of credit",
  retired: "Provider closed", // kilocode_change (CannonBolt PV-021)
  "no-key": "Not signed in here", // kilocode_change (CannonBolt GW-038): imported without its key
}

// kilocode_change start (CannonBolt PV-021)
/** "1 account needs you" for the accounts in use that wait for the user, or nothing. */
export function attentionText(
  providers: { enabled?: boolean; accounts: Pick<AccountHealth, "enabled" | "waitsForUser">[] }[],
): string | undefined {
  const count = providers
    .filter((provider) => provider.enabled !== false)
    .reduce((sum, item) => sum + item.accounts.filter((account) => account.enabled && account.waitsForUser).length, 0)
  if (!count) return undefined
  return count === 1 ? "1 account needs you" : `${count} accounts need you`
}
// kilocode_change end

/** An account's status in a few words. One that waits for you says why first. */
export function accountStatus(account: AccountHealth): string {
  if (account.waitsForUser) return `Needs you · ${attentionLabels[account.waitsForUser] ?? account.waitsForUser}`
  if (account.state === "cooling") return `Cooling · ${account.cooldownSecondsLeft ?? 0}s`
  return account.hasKey ? "Connected" : "Needs key"
}

/** Whether an account is listed under a filter of Providers. */
export function accountMatchesFilter(account: AccountHealth, filter: AccountFilter): boolean {
  const state = account.state ?? "connected"
  if (filter === "all") return true
  if (filter === "active")
    return Boolean(account.enabled && account.hasKey) && state !== "cooling" && !account.waitsForUser
  if (filter === "error") return state === "error"
  if (filter === "banned") return account.waitsForUser === "banned" || /banned/i.test(account.lastError ?? "")
  return state === "cooling" || account.waitsForUser === "out-of-credit"
}

/** An account's quota, from /admin/providers. */
export interface AccountQuota {
  remaining?: number
  limit?: number
  resetAt?: string
  observedAt?: string
  /** "headers": read from the provider's rate-limit headers (GW-046); unset: an account sync reported it. */
  source?: "headers"
}

const DURATION = /^(?:(\d+(?:\.\d+)?)h)?(?:(\d+(?:\.\d+)?)m)?(?:(\d+(?:\.\d+)?)s)?(?:(\d+)ms)?$/

/**
 * Seconds until a rate limit resets, from the forms providers send: seconds or a duration ("6m0s")
 * counted from when it was seen, a Unix time in seconds or milliseconds, or a date. Nothing once it
 * has passed, or when it can't be read.
 */
export function resetSeconds(
  resetAt: string | undefined,
  observedAt: string | undefined,
  now = Date.now(),
): number | undefined {
  const value = resetAt?.trim()
  if (!value) return undefined
  const seen = observedAt ? Date.parse(observedAt) : Number.NaN
  const fromSeen = (seconds: number) => (Number.isFinite(seen) ? (seen + seconds * 1000 - now) / 1000 : undefined)
  let left: number | undefined
  const duration = value.match(DURATION)
  if (/^\d+(?:\.\d+)?$/.test(value)) {
    const number = Number(value)
    left = number > 1e12 ? (number - now) / 1000 : number > 1e9 ? (number * 1000 - now) / 1000 : fromSeen(number)
  } else if (duration) {
    const [, hours = "0", minutes = "0", seconds = "0", millis = "0"] = duration
    left = fromSeen(Number(hours) * 3600 + Number(minutes) * 60 + Number(seconds) + Number(millis) / 1000)
  } else {
    const date = Date.parse(value)
    left = Number.isFinite(date) ? (date - now) / 1000 : undefined
  }
  return left !== undefined && left > 0 ? left : undefined
}

// GW-015: when a quota comes back.
/** How long until a quota resets: in days and hours for a weekly or monthly window, else as a wait. */
export function formatResetIn(seconds: number): string {
  const hours = Math.ceil(seconds / 3600)
  if (hours < 48) return formatWait(seconds)
  const rest = hours % 24
  return rest ? `${Math.floor(hours / 24)} d ${rest} h` : `${hours / 24} d`
}

/** " · resets in …" for a quota whose provider said when it comes back, else nothing. */
export function resetNote(resetAt: string | undefined, observedAt: string | undefined, now = Date.now()): string {
  const left = resetSeconds(resetAt, observedAt, now)
  return left === undefined ? "" : ` · resets in ${formatResetIn(left)}`
}

/** A Codex window's pill: what is left, and when it comes back if Codex said. */
export function codexWindowLabel(
  window: string,
  remaining: number,
  resetAt: string | undefined,
  now = Date.now(),
): string {
  return `${window} ${remaining}% left${resetNote(resetAt, undefined, now)}`
}

/** The windows Codex reports, each shown in its own pill. */
export const CODEX_WINDOWS = ["5h", "7d", "Monthly"] as const

// GW-047: earlier versions saved a quota's unit where its window belongs.
const UNITS = new Set(["percent", "credits"])

type QuotaAccount = { quota?: AccountQuota; usageWindow?: string; quotaByModel?: Record<string, number> }

/** A quota an account sync reported, named by the window its provider counts in, if any. */
function syncedQuotaLabel(providerId: string, account: QuotaAccount): string | undefined {
  const remaining = account.quota?.remaining
  if (providerId === "codebuddy-intl") return `Monthly ${100 - (remaining ?? 100)}% used`
  if (providerId === "openai-codex" && CODEX_WINDOWS.some((window) => account.quotaByModel?.[window] !== undefined))
    return undefined
  if (providerId === "github-copilot" && account.usageWindow === "credits") return `${remaining} credits left`
  const window = account.usageWindow && !UNITS.has(account.usageWindow) ? account.usageWindow : undefined
  return window ? `${window} ${remaining}% left` : `${remaining}% left`
}

/**
 * An account's quota as a short pill, or undefined when other pills already show it.
 * A header quota counts requests; a synced one names the window its provider counts in, if any.
 */
export function accountQuotaLabel(providerId: string, account: QuotaAccount, now = Date.now()): string | undefined {
  const quota = account.quota
  const reset = resetNote(quota?.resetAt, quota?.observedAt, now) // GW-015: synced quotas too
  if (quota?.source !== "headers" || quota.remaining === undefined) {
    const synced = syncedQuotaLabel(providerId, account)
    return synced === undefined ? undefined : synced + reset
  }
  const left =
    quota.limit !== undefined
      ? `${quota.remaining} of ${quota.limit} requests left`
      : `${quota.remaining} request${quota.remaining === 1 ? "" : "s"} left`
  return left + reset
}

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

export type AttentionReason = "banned" | "expired" | "out-of-credit"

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
}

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

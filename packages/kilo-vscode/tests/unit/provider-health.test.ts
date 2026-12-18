// kilocode_change - new file (CannonBolt GW-042): how Providers shows breakers, model locks and accounts that wait for you
import { describe, expect, it } from "bun:test"
import {
  accountMatchesFilter,
  accountQuotaLabel,
  CODEX_WINDOWS,
  accountStatus,
  breakerNotice,
  codexWindowLabel,
  formatResetIn,
  formatWait,
  modelLockLabel,
  modelLockTitle,
  resetSeconds,
} from "../../webview-ui/agent-manager/provider-health"

describe("Providers: what Gateway-Lite benched", () => {
  it("reads waits the way a person says them", () => {
    expect(formatWait(0)).toBe("0 s")
    expect(formatWait(44.2)).toBe("45 s")
    expect(formatWait(60)).toBe("1 min")
    expect(formatWait(900)).toBe("15 min")
    expect(formatWait(3900)).toBe("1 h 5 min")
    expect(formatWait(7200)).toBe("2 h")
  })

  it("says nothing about a breaker while all is well", () => {
    expect(breakerNotice(undefined)).toBeUndefined()
    expect(breakerNotice({ state: "ready", failuresInRow: 0, threshold: 3 })).toBeUndefined()
  })

  it("counts failures in a row, then says the provider rests and for how long", () => {
    expect(breakerNotice({ state: "ready", failuresInRow: 2, threshold: 3, reason: "HTTP 503" })).toEqual({
      tone: "muted",
      title: "2 of 3 failures in a row",
      detail:
        "Server errors, dropped connections or timeouts (last: HTTP 503). At 3 it rests for a while; any other answer starts the count again.",
    })
    expect(
      breakerNotice({ state: "resting", failuresInRow: 0, threshold: 3, reason: "HTTP 500", secondsLeft: 45 }),
    ).toEqual({
      tone: "warn",
      title: "Resting · back in 45 s",
      detail:
        "It failed several times in a row (last: HTTP 500). Nothing is sent to it until then; combos move on to their next step.",
    })
    expect(breakerNotice({ state: "trial", failuresInRow: 0, threshold: 3, reason: "HTTP 500" })).toMatchObject({
      tone: "warn",
      title: "Trying again",
      detail: expect.stringContaining("the next request tests it (last: HTTP 500)"),
    })
  })

  it("puts a shared limit first: it holds every account", () => {
    expect(
      breakerNotice({
        state: "ready",
        failuresInRow: 0,
        threshold: 3,
        sharedLimit: { reason: "HTTP 429", secondsLeft: 125 },
      }),
    ).toEqual({
      tone: "warn",
      title: "Resting · back in 3 min",
      detail:
        "A limit all its accounts share was reached (HTTP 429). Nothing is sent to it until then; combos move on to their next step.",
    })
  })

  it("shows a locked model with its wait, and says why in its tooltip", () => {
    const lock = { model: "m1", reason: "rate limited (HTTP 429)", secondsLeft: 30 }
    expect(modelLockLabel(lock)).toBe("m1 locked · 30 s")
    expect(modelLockTitle(lock, "account")).toBe(
      "m1 is not sent to this account for 30 s: rate limited (HTTP 429). Its other models and the other accounts are not affected. A passing test of the model ends it.",
    )
    expect(modelLockTitle(lock, "provider")).toContain("not sent to this provider's own key")
  })

  it("says why an account waits for you before anything else", () => {
    expect(accountStatus({ hasKey: true, state: "error", waitsForUser: "out-of-credit" })).toBe(
      "Needs you · Out of credit",
    )
    expect(accountStatus({ hasKey: true, state: "error", waitsForUser: "banned" })).toBe("Needs you · Banned")
    expect(accountStatus({ hasKey: true, state: "error", waitsForUser: "expired" })).toBe("Needs you · Signed out")
    expect(accountStatus({ hasKey: true, state: "cooling", cooldownSecondsLeft: 12 })).toBe("Cooling · 12s")
    expect(accountStatus({ hasKey: true, state: "ready" })).toBe("Connected")
    expect(accountStatus({ hasKey: false })).toBe("Needs key")
  })

  it("lists accounts that wait for you under Banned and Credits exhausted, not Active", () => {
    const banned = {
      enabled: true,
      hasKey: true,
      state: "error",
      waitsForUser: "banned" as const,
      lastError: "HTTP 403: Alpha refused this account's sign-in or key.",
    }
    const broke = { enabled: true, hasKey: true, state: "error", waitsForUser: "out-of-credit" as const }
    const cooling = { enabled: true, hasKey: true, state: "cooling" }
    const fine = { enabled: true, hasKey: true, state: "ready" }
    expect(accountMatchesFilter(banned, "banned")).toBe(true)
    expect(accountMatchesFilter(broke, "banned")).toBe(false)
    expect(accountMatchesFilter(broke, "exhausted")).toBe(true)
    expect(accountMatchesFilter(cooling, "exhausted")).toBe(true)
    expect(accountMatchesFilter(banned, "active")).toBe(false)
    expect(accountMatchesFilter(cooling, "active")).toBe(false)
    expect(accountMatchesFilter(fine, "active")).toBe(true)
    expect(accountMatchesFilter({ ...fine, enabled: false }, "active")).toBe(false)
    expect(accountMatchesFilter(banned, "error")).toBe(true)
    expect([banned, broke, cooling, fine].every((account) => accountMatchesFilter(account, "all"))).toBe(true)
  })
})

// GW-046: a quota from a provider's rate-limit headers counts requests of its limit, usually per minute.
describe("Providers: an account's quota", () => {
  const seen = "2026-12-18T10:00:00.000Z"
  const now = Date.parse(seen) + 10_000
  const headers = (quota: Record<string, unknown>) => ({
    quota: { source: "headers" as const, observedAt: seen, ...quota },
  })

  it("reads a header quota as requests left of the limit", () => {
    expect(accountQuotaLabel("groq", headers({ remaining: 40, limit: 1000 }), now)).toBe("40 of 1000 requests left")
    expect(accountQuotaLabel("groq", headers({ remaining: 12 }), now)).toBe("12 requests left")
    expect(accountQuotaLabel("groq", headers({ remaining: 1 }), now)).toBe("1 request left")
    expect(accountQuotaLabel("groq", headers({ remaining: 0, limit: 30 }), now)).toBe("0 of 30 requests left")
  })

  it("adds when it resets, in any form providers send it", () => {
    expect(accountQuotaLabel("groq", headers({ remaining: 40, limit: 1000, resetAt: "30s" }), now)).toBe(
      "40 of 1000 requests left · resets in 20 s",
    )
    expect(resetSeconds("6m0s", seen, now)).toBe(350)
    expect(resetSeconds("1h2m3s", seen, now)).toBe(3713)
    expect(resetSeconds("500ms", seen, Date.parse(seen))).toBe(0.5)
    expect(resetSeconds("60", seen, now)).toBe(50)
    expect(resetSeconds(String(Date.parse(seen) / 1000 + 120), seen, now)).toBe(110)
    expect(resetSeconds(String(Date.parse(seen) + 120_000), seen, now)).toBe(110)
    expect(resetSeconds("2026-12-18T10:02:00.000Z", seen, now)).toBe(110)
  })

  it("leaves the reset out once it has passed, or when it can't be read", () => {
    expect(resetSeconds("5s", seen, now)).toBeUndefined()
    expect(resetSeconds("soon", seen, now)).toBeUndefined()
    expect(resetSeconds("", seen, now)).toBeUndefined()
    expect(resetSeconds("30s", undefined, now)).toBeUndefined()
    expect(accountQuotaLabel("groq", headers({ remaining: 40, limit: 1000, resetAt: "5s" }), now)).toBe(
      "40 of 1000 requests left",
    )
  })

  // GW-047: a synced quota names the window its provider counts in, or none, and never a unit as a window.
  it("names the window each synced provider counts its quota in", () => {
    const percent = (remaining: number, usageWindow?: string) => ({ usageWindow, quota: { remaining, limit: 100 } })
    expect(accountQuotaLabel("cursor", percent(80, "Billing period"))).toBe("Billing period 80% left")
    expect(accountQuotaLabel("github-copilot", percent(64, "Monthly"))).toBe("Monthly 64% left")
    expect(accountQuotaLabel("grok-build", percent(75, "7d"))).toBe("7d 75% left")
    expect(accountQuotaLabel("codebuddy-intl", { usageWindow: "Monthly", quota: { remaining: 40 } })).toBe(
      "Monthly 60% used",
    )
  })

  it("counts Copilot credits as credits", () => {
    expect(accountQuotaLabel("github-copilot", { usageWindow: "credits", quota: { remaining: 40 } })).toBe(
      "40 credits left",
    )
  })

  it("names no window when the provider reports none", () => {
    expect(accountQuotaLabel("antigravity", { quota: { remaining: 40 } })).toBe("40% left")
    expect(accountQuotaLabel("openai-codex", { quota: { remaining: 35, limit: 100 } })).toBe("35% left")
  })

  it("leaves Codex to its own window pills when it has them", () => {
    expect(CODEX_WINDOWS).toEqual(["5h", "7d", "Monthly"])
    const codex = { quota: { remaining: 35, limit: 100 }, quotaByModel: { "5h": 35, "7d": 60 } }
    expect(accountQuotaLabel("openai-codex", codex)).toBeUndefined()
  })

  // GW-015: people need to know when a quota comes back, including Codex's 5-hour and weekly windows.
  it("says in days and hours when a weekly or monthly quota comes back", () => {
    expect(formatResetIn(20)).toBe("20 s")
    expect(formatResetIn(7800)).toBe("2 h 10 min")
    expect(formatResetIn(47 * 3600)).toBe("47 h")
    expect(formatResetIn(48 * 3600)).toBe("2 d")
    expect(formatResetIn(3 * 86400 + 4 * 3600)).toBe("3 d 4 h")
    expect(formatResetIn(3 * 86400 + 3 * 3600 + 1)).toBe("3 d 4 h")
    expect(formatResetIn(30 * 86400)).toBe("30 d")
  })

  it("adds when a synced quota comes back", () => {
    const at = (seconds: number) => new Date(now + seconds * 1000).toISOString()
    const synced = (usageWindow: string, remaining: number, resetAt?: string) => ({
      usageWindow,
      quota: { remaining, limit: 100, resetAt, observedAt: seen },
    })
    expect(accountQuotaLabel("github-copilot", synced("Monthly", 64, at(13 * 86400)), now)).toBe(
      "Monthly 64% left · resets in 13 d",
    )
    expect(accountQuotaLabel("cursor", synced("Billing period", 80, at(5 * 86400 + 7200)), now)).toBe(
      "Billing period 80% left · resets in 5 d 2 h",
    )
    expect(accountQuotaLabel("github-copilot", synced("credits", 40, at(3600)), now)).toBe(
      "40 credits left · resets in 1 h",
    )
    expect(accountQuotaLabel("github-copilot", synced("Monthly", 64), now)).toBe("Monthly 64% left")
    expect(accountQuotaLabel("github-copilot", synced("Monthly", 64, at(-60)), now)).toBe("Monthly 64% left")
  })

  it("says when each Codex window comes back", () => {
    const at = (seconds: number) => new Date(now + seconds * 1000).toISOString()
    expect(codexWindowLabel("5h", 65, at(7800), now)).toBe("5h 65% left · resets in 2 h 10 min")
    expect(codexWindowLabel("7d", 30, at(4 * 86400 + 3600), now)).toBe("7d 30% left · resets in 4 d 1 h")
    expect(codexWindowLabel("7d", 30, undefined, now)).toBe("7d 30% left")
    expect(codexWindowLabel("5h", 65, at(-1), now)).toBe("5h 65% left")
    const codex = { quota: { remaining: 35, limit: 100, resetAt: at(60) }, quotaByModel: { "5h": 35 } }
    expect(accountQuotaLabel("openai-codex", codex, now)).toBeUndefined()
  })

  it("never shows a unit saved by earlier versions as a window", () => {
    const old = (usageWindow: string) => ({ usageWindow, quota: { remaining: 80, limit: 100 } })
    expect(accountQuotaLabel("cursor", old("percent"))).toBe("80% left")
    expect(accountQuotaLabel("github-copilot", old("percent"))).toBe("80% left")
    expect(accountQuotaLabel("grok-build", old("credits"))).toBe("80% left")
  })
})

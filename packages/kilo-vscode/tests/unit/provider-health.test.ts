// kilocode_change - new file (CannonBolt GW-042): how Providers shows breakers, model locks and accounts that wait for you
import { describe, expect, it } from "bun:test"
import {
  accountMatchesFilter,
  accountStatus,
  breakerNotice,
  formatWait,
  modelLockLabel,
  modelLockTitle,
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

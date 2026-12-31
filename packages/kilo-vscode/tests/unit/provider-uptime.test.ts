// kilocode_change - new file (CannonBolt GW-035): each provider's last 24 hours in Providers
import { describe, expect, it } from "bun:test"
import type { ProviderBreaker } from "../../webview-ui/agent-manager/provider-health"
import { hourLabel, uptimeLine, uptimeState, type ProviderUptime } from "../../webview-ui/agent-manager/provider-uptime"
import { fixture } from "../fixtures/run"

const ready: ProviderBreaker = { state: "ready", failuresInRow: 0, threshold: 3 }
const resting: ProviderBreaker = {
  state: "resting",
  failuresInRow: 3,
  threshold: 3,
  reason: "HTTP 503",
  secondsLeft: 40,
}
const uptime = (attempts: number, failed: number, p50LatencyMs?: number, p95LatencyMs?: number): ProviderUptime => ({
  attempts,
  failed,
  successRate: attempts ? (attempts - failed) / attempts : 0,
  p50LatencyMs,
  p95LatencyMs,
  hours: [],
})

describe("a provider's last 24 hours", () => {
  it("is one line: how often it answered, and how fast", () => {
    const line = uptimeLine(uptime(50, 1, 1200, 4100), ready, true)
    expect(line).toMatchObject({ tone: "good", text: "98% answered · p50 1.20 s · p95 4.10 s" })
    expect(line?.title).toContain("49 of 50 requests answered in the last 24 hours.")
    expect(uptimeLine(uptime(1, 0, 800, 800), undefined, true)?.title).toStartWith("1 of 1 request answered")
  })

  it("has the tone of its rate, and never rounds a failure away", () => {
    expect(uptimeLine(uptime(10, 1, 5, 5), ready, true)?.tone).toBe("warn")
    expect(uptimeLine(uptime(10, 5, 5, 5), ready, true)?.tone).toBe("bad")
    expect(uptimeLine(uptime(5000, 1, 900, 900), ready, true)?.text).toStartWith("99.9% answered")
    // It answered nothing, so there are no times to show.
    expect(uptimeLine(uptime(4, 4), ready, true)).toMatchObject({ tone: "bad", text: "0% answered" })
  })

  it("puts a resting provider's wait first, asked or not", () => {
    expect(uptimeLine(uptime(10, 0, 500, 500), resting, true)).toMatchObject({
      tone: "warn",
      text: "Resting · back in 40 s · 100% answered · p50 500 ms · p95 500 ms",
    })
    expect(uptimeLine(undefined, resting, false)).toMatchObject({ tone: "warn", text: "Resting · back in 40 s" })
  })

  it("says so when nothing was asked, and stays silent for a provider that isn't connected", () => {
    expect(uptimeLine(undefined, ready, true)).toMatchObject({ tone: "muted", text: "No requests in 24 h" })
    expect(uptimeLine(undefined, ready, false)).toBeUndefined()
  })

  it("names the breaker's state", () => {
    expect(uptimeState(ready)).toEqual({ tone: "good", text: "Ready" })
    expect(uptimeState(undefined)).toEqual({ tone: "good", text: "Ready" })
    expect(uptimeState(resting)).toMatchObject({ tone: "warn", text: "Resting · back in 40 s" })
    expect(uptimeState({ ...ready, state: "trial" })).toMatchObject({ tone: "warn", text: "Trying again" })
    expect(uptimeState({ ...ready, failuresInRow: 1 })).toMatchObject({
      tone: "muted",
      text: "1 of 3 failures in a row",
    })
  })

  it("tells each hour apart", () => {
    expect(hourLabel({ at: "2026-06-10T09", ok: 0, failed: 0 })).toEqual({
      tone: "muted",
      title: "09:00 · no requests",
    })
    expect(hourLabel({ at: "2026-06-10T09", ok: 1, failed: 0 })).toEqual({ tone: "good", title: "09:00 · 1 request" })
    expect(hourLabel({ at: "2026-06-10T23", ok: 1, failed: 2 })).toEqual({
      tone: "bad",
      title: "23:00 · 3 requests, 2 failed",
    })
  })
})

it("Providers shows it on the card and on the provider's page", () => fixture("providers-uptime"), 90_000)

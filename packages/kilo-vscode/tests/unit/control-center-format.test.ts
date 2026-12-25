import { describe, expect, it } from "bun:test"
import {
  cachedNote,
  cachedShare,
  comboModelId,
  formatClock,
  formatCount,
  formatLatency,
  formatPercent,
  formatRelative,
  gatewayStatus,
  maskedNote,
  pointLabel,
  rateTone,
  readyAccountCount,
  rowParts,
  stepLockNote,
  stepStatusLabel,
  stepTone,
  strategyLabel,
} from "../../webview-ui/agent-manager/control-center/format"
import type { StepPreview } from "../../webview-ui/agent-manager/control-center/types"

describe("Control Center formatting", () => {
  it("SC-009: says how many secrets were masked, and their kinds", () => {
    expect(maskedNote(undefined)).toBeUndefined()
    expect(maskedNote([])).toBeUndefined()
    expect(maskedNote([{ kind: "password", count: 1 }])).toEqual({ text: "1 secret masked", kinds: "1 password" })
    expect(
      maskedNote([
        { kind: "GitHub token", count: 2 },
        { kind: "password", count: 1 },
      ]),
    ).toEqual({ text: "3 secrets masked", kinds: "2 GitHub token, 1 password" })
  })

  it("formats counts in full below ten thousand and compactly above", () => {
    expect(formatCount(0)).toBe("0")
    expect(formatCount(-3)).toBe("0")
    expect(formatCount(Number.NaN)).toBe("0")
    expect(formatCount(950)).toBe("950")
    expect(formatCount(9_999)).toBe("9,999")
    expect(formatCount(12_400)).toBe("12.4K")
    expect(formatCount(3_100_000)).toBe("3.1M")
  })

  it("never rounds a partial rate up to 100% or a small one down to 0%", () => {
    expect(formatPercent(0)).toBe("0%")
    expect(formatPercent(1)).toBe("100%")
    expect(formatPercent(0.5)).toBe("50%")
    expect(formatPercent(0.987)).toBe("98.7%")
    expect(formatPercent(0.99999)).toBe("99.9%")
    expect(formatPercent(0.0001)).toBe("0.1%")
  })

  it("formats latency for people", () => {
    expect(formatLatency(undefined)).toBe("—")
    expect(formatLatency(0)).toBe("—")
    expect(formatLatency(840.4)).toBe("840 ms")
    expect(formatLatency(1_520)).toBe("1.52 s")
    expect(formatLatency(12_340)).toBe("12.3 s")
    expect(formatLatency(64_000)).toBe("1 min 4 s")
    expect(formatLatency(120_000)).toBe("2 min")
  })

  it("says how long ago something happened", () => {
    const now = Date.parse("2026-12-07T12:00:00Z")
    expect(formatRelative(undefined, now)).toBe("Never")
    expect(formatRelative("not a date", now)).toBe("Never")
    expect(formatRelative("2026-12-07T11:59:40Z", now)).toBe("just now")
    expect(formatRelative("2026-12-07T11:48:00Z", now)).toBe("12 min ago")
    expect(formatRelative("2026-12-07T09:00:00Z", now)).toBe("3 h ago")
    expect(formatRelative("2026-12-05T12:00:00Z", now)).toBe("2 d ago")
    expect(formatRelative("2026-10-01T12:00:00Z", now)).toMatch(/Oct/)
  })

  it("labels chart points and log rows in local time", () => {
    expect(pointLabel("2026-12-07T09")).toBe("09:00")
    expect(pointLabel("2026-12-07")).toBe("Dec 7")
    const at = new Date(2026, 11, 7, 14, 5, 9).toISOString()
    expect(formatClock(at)).toBe("14:05:09")
    expect(formatClock("nope")).toBe("")
  })

  it("names strategies and step states the way the editor shows them", () => {
    expect(strategyLabel("round-robin")).toBe("Round robin")
    expect(stepStatusLabel("no-account")).toBe("No account")
    expect(stepTone("ready")).toBe("good")
    expect(stepTone("cooling")).toBe("warn")
    expect(stepTone("duplicate")).toBe("muted")
    expect(stepTone("missing-provider")).toBe("bad")
    expect(rateTone(1, 0)).toBe("muted")
    expect(rateTone(0.97, 10)).toBe("good")
    expect(rateTone(0.85, 10)).toBe("warn")
    expect(rateTone(0.4, 10)).toBe("bad")
  })

  it("names a resting provider and a locked model, and counts only accounts the next request would use (GW-042)", () => {
    expect(stepStatusLabel("resting")).toBe("Provider resting")
    expect(stepStatusLabel("locked")).toBe("Model locked")
    expect(stepTone("resting")).toBe("warn")
    expect(stepTone("locked")).toBe("warn")
    const step: StepPreview = {
      index: 0,
      provider: "alpha",
      providerName: "Alpha",
      model: "m1",
      status: "ready",
      accounts: [
        {
          id: "a",
          label: "Work",
          state: "ready",
          modelLock: { model: "m1", reason: "rate limited (HTTP 429)", secondsLeft: 30 },
        },
        { id: "b", label: "Home", state: "ready" },
        { id: "c", label: "Spare", state: "cooling", cooldownSecondsLeft: 40 },
      ],
    }
    expect(readyAccountCount(step)).toBe(1)
    expect(stepLockNote(step)).toBe("Locked on Work for 30 s: rate limited (HTTP 429)")
    expect(stepLockNote({ ...step, accounts: [step.accounts[1]!] })).toBeUndefined()
  })

  it("splits usage row ids and builds combo model ids", () => {
    expect(rowParts("gemini/models/gemini-2.5-pro", "model")).toEqual(["gemini", "models/gemini-2.5-pro"])
    expect(rowParts("groq:Work key", "account")).toEqual(["groq", "Work key"])
    expect(rowParts("fast#2", "step")).toEqual(["fast", "2"])
    expect(rowParts("plain", "model")).toEqual(["plain", ""])
    expect(comboModelId("fast")).toBe("cannonbolt/fast")
  })

  it("sums up Gateway-Lite for the sidebar in one line", () => {
    const account = (enabled: boolean, hasKey: boolean) => ({ id: "a", label: "a", enabled, hasKey })
    expect(gatewayStatus(undefined, false)).toEqual({ state: "checking", text: "Checking…" })
    expect(gatewayStatus(undefined, true)).toEqual({ state: "offline", text: "Not answering yet" })
    expect(gatewayStatus([{ accounts: [account(true, false)] }, { accounts: [] }], false)).toEqual({ state: "idle", text: "No provider connected" })
    expect(gatewayStatus([{ accounts: [account(true, true)] }], false)).toEqual({ state: "online", text: "1 provider · 1 account" })
    expect(
      gatewayStatus([{ accounts: [account(true, true), account(true, true), account(false, true)] }, { accounts: [account(true, true)] }], false),
    ).toEqual({ state: "online", text: "2 providers · 3 accounts" })
  })
})

describe("GW-048: prompt-cache hits", () => {
  it("gives the share of tokens in a provider read from its prompt cache", () => {
    expect(cachedShare(64, 100)).toBe(0.64)
    expect(cachedShare(1024, 1024)).toBe(1)
    // A count larger than the prompt never reads as more than all of it.
    expect(cachedShare(500, 100)).toBe(1)
  })

  it("says nothing when no hit was reported", () => {
    expect(cachedShare(undefined, 100)).toBeUndefined()
    expect(cachedShare(0, 100)).toBeUndefined()
    expect(cachedShare(10, 0)).toBeUndefined()
    expect(cachedShare(Number.NaN, 100)).toBeUndefined()
    expect(cachedNote(undefined, 100)).toBeUndefined()
    expect(cachedNote(0, 100)).toBeUndefined()
  })

  it("writes a short note for a row or a request", () => {
    expect(cachedNote(64, 100)).toBe("64 cached (64%)")
    expect(cachedNote(150, 200)).toBe("150 cached (75%)")
    expect(cachedNote(12_400, 13_000)).toBe("12.4K cached (95.4%)")
  })
})

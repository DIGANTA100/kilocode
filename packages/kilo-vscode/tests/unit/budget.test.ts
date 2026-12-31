// kilocode_change - new file (CannonBolt GW-026)
import { describe, expect, it } from "bun:test"
import {
  budgetText,
  formatUsd,
  parseLimit,
  spendText,
  unpricedNote,
} from "../../webview-ui/agent-manager/control-center/budget"
import { fixture } from "../fixtures/run"

describe("spend and budgets in words", () => {
  it("shows amounts, and never an unknown price as nothing", () => {
    expect([0, 0.0004, 0.05, 12.345, 1234.5, Number.NaN].map(formatUsd)).toEqual([
      "$0.00",
      "< $0.01",
      "$0.05",
      "$12.35",
      "$1,234.50",
      "$0.00",
    ])
    expect([spendText(0, 0), spendText(0, 2), spendText(1.5, 0), spendText(1.5, 2)]).toEqual([
      "$0.00",
      "—",
      "$1.50",
      "$1.50 +",
    ])
    expect(unpricedNote(0)).toBeUndefined()
    expect(unpricedNote(1)).toBe("1 answer not counted: the model's price is not known")
    expect(unpricedNote(3)).toStartWith("3 answers")
  })

  it("reads a limit and asks again instead of guessing", () => {
    expect(["", "  ", "5", "$ 12.50", "1,000.50", "0.05"].map(parseLimit)).toEqual([null, null, 5, 12.5, 1000.5, 0.05])
    for (const odd of ["0", "-1", "1,5", "1.234", "five", "1e3", "1000001", "1,00"])
      expect(parseLimit(odd)).toBeUndefined()
  })

  it("says what a used-up budget does", () => {
    const base = { daily: 5, monthly: null, action: "block", state: "ok" } as const
    expect(budgetText({ ...base, daily: null })).toContain("No limit is set")
    expect(budgetText(base)).toContain("only free and local models answer")
    expect(budgetText({ ...base, state: "reached" })).toBe("Used up: only free and local models answer now.")
    expect(budgetText({ ...base, action: "warn", state: "reached" })).toContain("Paid models still answer")
  })

  it("the budget card shows, saves and keeps what you type", () => fixture("budget-card"), 30_000)
})

// kilocode_change - new file (CannonBolt AG-017): the session header's Gateway-Lite totals
import { describe, expect, test } from "bun:test"
import type { SessionModelUsage } from "../../webview-ui/src/types/messages"
import {
  MAX_TASK_IDS,
  gatewayTaskIds,
  hasGatewayUsage,
  gatewayUsageLines,
  type GatewayTaskUsage,
} from "../../webview-ui/src/context/gateway-task-usage"

const tokens = { input: 10, output: 2, reasoning: 0, cache: { read: 0, write: 0 } }
const usage = (models: Array<{ providerID: string; steps: number }>, sessionIDs = ["ses_root", "ses_child"]) =>
  ({
    sessionIDs,
    totals: { steps: models.reduce((sum, model) => sum + model.steps, 0), cost: 0, tokens },
    models: models.map((model) => ({ ...model, modelID: "m", cost: 0, tokens })),
  }) satisfies SessionModelUsage

const totals = (patch: Partial<GatewayTaskUsage> = {}): GatewayTaskUsage => ({
  recording: true,
  tasks: ["ses_root"],
  found: ["ses_root"],
  first: "2026-12-17T10:00:00.000Z",
  last: "2026-12-17T10:05:00.000Z",
  requests: 0,
  successes: 0,
  failures: 0,
  cancelled: 0,
  tokensIn: 0,
  tokensOut: 0,
  estimated: 0,
  tokensSaved: 0,
  failovers: 0,
  models: {},
  ...patch,
})

const count = (value: number) => value.toLocaleString("en-US")

describe("gateway task usage", () => {
  test("shows the section only when Gateway-Lite served the session", () => {
    // Its ledger decides, whichever provider (cannonbolt, or kilo without an account) reached it.
    expect(hasGatewayUsage(undefined)).toBe(false)
    expect(hasGatewayUsage(totals({ found: [], requests: 0 }))).toBe(false)
    expect(hasGatewayUsage(totals({ found: ["ses_root"], requests: 0 }))).toBe(false)
    expect(hasGatewayUsage(totals({ found: ["ses_root"], requests: 1 }))).toBe(true)
  })

  test("asks for every session the header covers, the open one first, without repeats", () => {
    expect(gatewayTaskIds("ses_child", usage([], ["ses_root", "ses_child", "ses_other"]))).toEqual([
      "ses_child",
      "ses_root",
      "ses_other",
    ])
    expect(gatewayTaskIds("ses_new", undefined)).toEqual(["ses_new"])
    expect(gatewayTaskIds("ses_a", usage([], ["", "ses_a"]))).toEqual(["ses_a"])
    const many = Array.from({ length: 150 }, (_, index) => `ses_${index}`)
    const ids = gatewayTaskIds("ses_open", usage([], many))
    expect(ids).toHaveLength(MAX_TASK_IDS)
    expect(ids[0]).toBe("ses_open")
  })

  test("writes the totals as short lines", () => {
    expect(
      gatewayUsageLines(
        totals({
          requests: 1234,
          successes: 1230,
          failures: 3,
          cancelled: 1,
          tokensIn: 98765,
          tokensOut: 4321,
          tokensSaved: 500,
          failovers: 1,
          estimated: 2,
          models: { "groq/llama": 1, "gemini/pro": 1200, "alpha/a": 29 },
        }),
        count,
      ),
    ).toEqual({
      requests: "1,234 requests · 3 failed · 1 stopped · 1 failover",
      tokens: "In 98,765 · Out 4,321 · Saved 500",
      models: [
        { id: "gemini/pro", served: "1,200 answers" },
        { id: "alpha/a", served: "29 answers" },
        { id: "groq/llama", served: "1 answer" },
      ],
      notes: ["Some token counts are estimated: the provider reported none."],
    })
  })

  test("leaves out what did not happen, and says when the ledger is off", () => {
    expect(gatewayUsageLines(totals({ requests: 1, successes: 1, tokensIn: 5, tokensOut: 2 }), count)).toEqual({
      requests: "1 request",
      tokens: "In 5 · Out 2",
      models: [],
      notes: [],
    })
    expect(gatewayUsageLines(totals({ requests: 2, failovers: 2, recording: false }), count)).toMatchObject({
      requests: "2 requests · 2 failovers",
      notes: ["The usage ledger is turned off, so new requests are not counted."],
    })
  })
})

import { describe, expect, test } from "bun:test"
import { resolveFimTarget } from "../src/fim"

describe("FIM target resolution", () => {
  test("keeps gateway autocomplete models on Kilo Gateway", () => {
    expect(resolveFimTarget("kilo", "mistralai/codestral-2508")).toEqual({
      provider: "kilo",
      model: "mistralai/codestral-2508",
      url: "https://ai-gateway.kilo.ai/api/v1/fim/completions",
    })
  })

  test("routes explicit provider autocomplete models directly", () => {
    expect(resolveFimTarget("mistral", "codestral-2508")).toEqual({
      provider: "mistral",
      model: "codestral-2508",
    })
  })

  // kilocode_change start - CannonBolt AG-015: the default is Gateway-Lite's instant-tab combo
  test("falls back to the default model for retired direct providers", () => {
    expect(resolveFimTarget("inception", "mercury-edit-2")).toEqual({
      provider: "cannonbolt",
      model: "cannonbolt/instant-tab",
    })
  })

  test("sends Gateway-Lite's instant-tab combo, and an unset provider, to Gateway-Lite", () => {
    expect(resolveFimTarget("cannonbolt", "cannonbolt/instant-tab")).toEqual({
      provider: "cannonbolt",
      model: "cannonbolt/instant-tab",
    })
    expect(resolveFimTarget()).toEqual({ provider: "cannonbolt", model: "cannonbolt/instant-tab" })
    expect(resolveFimTarget(undefined, "mistralai/codestral-2508")).toEqual({
      provider: "cannonbolt",
      model: "cannonbolt/instant-tab",
    })
  })
  // kilocode_change end

  test("preserves gateway model pass-through behavior", () => {
    // kilocode_change - CannonBolt AG-015: the unset-provider cases moved to Gateway-Lite (above)
    expect(resolveFimTarget("kilo", "custom/fim-model")).toEqual({
      provider: "kilo",
      model: "custom/fim-model",
      url: "https://ai-gateway.kilo.ai/api/v1/fim/completions",
    })
  })
})

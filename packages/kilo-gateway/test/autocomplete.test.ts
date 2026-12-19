import { describe, expect, test } from "bun:test"
import {
  AUTOCOMPLETE_MODELS,
  DEFAULT_AUTOCOMPLETE_MODEL,
  DEFAULT_AUTOCOMPLETE_MODEL_ID,
  DEFAULT_AUTOCOMPLETE_PROVIDER_ID,
  getAutocompleteModel,
  validAutocompleteModel,
  validAutocompleteProvider,
} from "../src/autocomplete"

describe("DEFAULT_AUTOCOMPLETE_MODEL", () => {
  // kilocode_change start - CannonBolt AG-015: the default is Gateway-Lite's instant-tab combo
  test("resolves to Gateway-Lite's instant-tab combo", () => {
    const match = AUTOCOMPLETE_MODELS.find(
      (m) => m.providerID === DEFAULT_AUTOCOMPLETE_PROVIDER_ID && m.modelID === DEFAULT_AUTOCOMPLETE_MODEL_ID,
    )
    expect(DEFAULT_AUTOCOMPLETE_PROVIDER_ID).toBe("cannonbolt")
    expect(DEFAULT_AUTOCOMPLETE_MODEL_ID).toBe("cannonbolt/instant-tab")
    expect(match).toBeDefined()
    expect(DEFAULT_AUTOCOMPLETE_MODEL).toBe(match!)
    expect(DEFAULT_AUTOCOMPLETE_MODEL).toMatchObject({
      provider: "Gateway-Lite",
      requestModel: "cannonbolt/instant-tab",
    })
    expect(DEFAULT_AUTOCOMPLETE_MODEL.directProvider).toBeUndefined()
  })

  test("an unset provider takes the default; Kilo Gateway and Mistral stay choosable", () => {
    expect(getAutocompleteModel(undefined, undefined)).toBe(DEFAULT_AUTOCOMPLETE_MODEL)
    expect(getAutocompleteModel("kilo", "mistralai/codestral-2508").providerID).toBe("kilo")
    expect(getAutocompleteModel("mistral", "codestral-2508").directProvider).toBe("mistral")
    expect(validAutocompleteProvider("cannonbolt")).toBe(true)
    expect(validAutocompleteModel("cannonbolt/instant-tab")).toBe(true)
  })
  // kilocode_change end
})

describe("retired autocomplete models", () => {
  test("fall back to the default model", () => {
    expect(getAutocompleteModel("kilo", "inception/mercury-next-edit")).toBe(DEFAULT_AUTOCOMPLETE_MODEL)
    expect(getAutocompleteModel("inception", "mercury-edit-2")).toBe(DEFAULT_AUTOCOMPLETE_MODEL)
  })

  test("are not valid provider or model values", () => {
    expect(validAutocompleteProvider("inception")).toBe(false)
    expect(validAutocompleteModel("mercury-next-edit")).toBe(false)
  })
})

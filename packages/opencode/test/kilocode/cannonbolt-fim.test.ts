// kilocode_change - new file (CannonBolt AG-015): where autocomplete's FIM requests go for Gateway-Lite
import { describe, expect, test } from "bun:test"
import {
  CANNONBOLT_GATEWAY_DEFAULT_BASE_URL,
  CANNONBOLT_GATEWAY_KEY_ENV,
  cannonboltFimEndpoint,
} from "../../src/kilocode/cannonbolt-gateway"

// Made up at run time: never a real key.
const key = ["test", "gateway", "key"].join("-")

describe("cannonboltFimEndpoint", () => {
  test("uses the cannonbolt provider's configured address and key", () => {
    expect(cannonboltFimEndpoint({ baseURL: "http://127.0.0.1:31000/v1/", apiKey: key }, {})).toEqual({
      url: "http://127.0.0.1:31000/v1/fim/completions",
      token: key,
    })
  })

  test("falls back to Gateway-Lite's default address and the engine's key", () => {
    expect(CANNONBOLT_GATEWAY_DEFAULT_BASE_URL).toBe("http://127.0.0.1:20128/v1")
    expect(cannonboltFimEndpoint(undefined, { [CANNONBOLT_GATEWAY_KEY_ENV]: key })).toEqual({
      url: "http://127.0.0.1:20128/v1/fim/completions",
      token: key,
    })
    // An `{env:...}` reference the config left unresolved is not a key.
    expect(
      cannonboltFimEndpoint({ apiKey: "{env:CANNONBOLT_GATEWAY_KEY}" }, { [CANNONBOLT_GATEWAY_KEY_ENV]: key }).token,
    ).toBe(key)
  })

  test("has no key when neither the config nor the engine gives one", () => {
    expect(cannonboltFimEndpoint({ baseURL: " " }, {})).toEqual({ url: "http://127.0.0.1:20128/v1/fim/completions" })
    expect(cannonboltFimEndpoint("not options", { [CANNONBOLT_GATEWAY_KEY_ENV]: "" })).toEqual({
      url: "http://127.0.0.1:20128/v1/fim/completions",
    })
  })
})

// kilocode_change - new file (CannonBolt SC-003)
import { describe, expect, it } from "bun:test"
import {
  fetchGatewayKey,
  gatewayAuthHeaders,
  GATEWAY_KEY_COMMAND,
  GATEWAY_KEY_ENV,
  GATEWAY_KEY_REF,
} from "../../src/services/cannonbolt-gateway-key"

const key = "a".repeat(64)

describe("fetchGatewayKey", () => {
  it("asks the core extension's command for the key", async () => {
    const asked: string[] = []
    expect(await fetchGatewayKey(async (command) => (asked.push(command), key))).toBe(key)
    expect(asked).toEqual([GATEWAY_KEY_COMMAND])
  })

  it("gives an empty key when the command is missing, fails or answers something else", async () => {
    expect(await fetchGatewayKey(async () => { throw new Error("command 'cannonbolt.gateway.agentKey' not found") })).toBe("")
    expect(await fetchGatewayKey(async () => undefined)).toBe("")
    expect(await fetchGatewayKey(async () => "not-a-key")).toBe("")
    expect(await fetchGatewayKey(async () => ({ key }))).toBe("")
  })

  it("does not wait forever for the core extension", async () => {
    const started = Date.now()
    expect(await fetchGatewayKey(() => new Promise(() => {}), 50)).toBe("")
    expect(Date.now() - started).toBeLessThan(2000)
  })
})

describe("gateway key in config and requests", () => {
  it("stores only an environment reference in the provider config", () => {
    expect(GATEWAY_KEY_REF).toBe(`{env:${GATEWAY_KEY_ENV}}`)
    expect(GATEWAY_KEY_REF).not.toContain(key)
  })

  it("sends the key as a bearer token, and nothing without one", () => {
    expect(gatewayAuthHeaders(key)).toEqual({ authorization: `Bearer ${key}` })
    expect(gatewayAuthHeaders("")).toEqual({})
  })
})

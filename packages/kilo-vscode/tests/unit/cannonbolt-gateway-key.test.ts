// kilocode_change - new file (CannonBolt SC-003)
import { describe, expect, it } from "bun:test"
import { readFileSync } from "node:fs"
import { join } from "node:path"
import {
  CORE_EXTENSION_ID,
  fetchGatewayKey,
  gatewayAuthHeaders,
  GATEWAY_KEY_COMMAND,
  GATEWAY_KEY_ENV,
  GATEWAY_KEY_REF,
} from "../../src/cannonbolt/gateway-key"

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

  it("asks again while the core extension starts, and takes the first key", async () => {
    // The first call is held until the core extension has wholly started; the second is refused.
    const answers = [
      () => new Promise(() => {}),
      () => Promise.reject(new Error("command not found")),
      () => Promise.resolve(key),
    ]
    const asked: string[] = []
    const run = (command: string) => answers[Math.min(asked.push(command), answers.length) - 1]!()
    const started = Date.now()
    expect(await fetchGatewayKey(run, 5000, 20)).toBe(key)
    expect(Date.now() - started).toBeLessThan(2000)
    const count = asked.length
    await new Promise((resolve) => setTimeout(resolve, 80))
    expect(asked.length).toBe(count) // nothing is asked once there is a key
  })

  it("gives an empty key when asking again never helps", async () => {
    expect(await fetchGatewayKey(async () => undefined, 80, 20)).toBe("")
  })

  it("the CLI's server asks again for a minute when the core extension is there", () => {
    const source = readFileSync(join(import.meta.dir, "../../src/services/cli-backend/server-manager.ts"), "utf8")
    expect(source).toContain("getExtension(CORE_EXTENSION_ID)")
    expect(source).toContain("fetchGatewayKey(ask, 60_000, 1_000)")
    // The core extension's own test (gateway-ready.test.cjs) keeps this id.
    expect(CORE_EXTENSION_ID).toBe("cannonbolt.cannonbolt-core")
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

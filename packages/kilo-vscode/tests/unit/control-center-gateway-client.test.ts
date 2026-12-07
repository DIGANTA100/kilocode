import { describe, expect, it } from "bun:test"
import {
  createGatewayClient,
  friendlyGatewayError,
  type GatewayRequestMessage,
  type GatewayTransport,
} from "../../webview-ui/agent-manager/control-center/gateway-client"

function fakeTransport() {
  const sent: GatewayRequestMessage[] = []
  const handlers = new Set<(message: { type: string; [key: string]: unknown }) => void>()
  const transport: GatewayTransport = {
    postMessage: (message) => sent.push(message),
    onMessage: (handler) => {
      handlers.add(handler)
      return () => handlers.delete(handler)
    },
  }
  const reply = (message: Record<string, unknown>) => handlers.forEach((handler) => handler({ type: "gateway.result", ...message }))
  return { sent, transport, reply, listeners: () => handlers.size }
}

describe("Control Center gateway client", () => {
  it("sends the action with its combo id and payload, and resolves with the data", async () => {
    const { sent, transport, reply } = fakeTransport()
    const client = createGatewayClient(transport, "t")
    const result = client.request<{ ok: boolean }>("combos.patch", { comboId: "fast", payload: { enabled: false } })
    expect(sent).toHaveLength(1)
    expect(sent[0]).toMatchObject({ type: "gateway.request", action: "combos.patch", comboId: "fast", payload: { enabled: false } })
    expect(sent[0]!.id.startsWith("t-")).toBe(true)
    expect("providerId" in sent[0]!).toBe(false)
    reply({ id: sent[0]!.id, ok: true, data: { ok: true } })
    expect(await result).toEqual({ ok: true })
  })

  it("matches answers to requests by id and ignores other webview traffic", async () => {
    const { sent, transport, reply } = fakeTransport()
    const client = createGatewayClient(transport)
    const first = client.request<string>("combos.list")
    const second = client.request<string>("usage.summary", { payload: { range: "7d" } })
    reply({ id: "someone-else", ok: true, data: "x" })
    reply({ id: sent[1]!.id, ok: true, data: "second" })
    reply({ id: sent[0]!.id, ok: true, data: "first" })
    expect(await Promise.all([first, second])).toEqual(["first", "second"])
  })

  it("rejects failures with one friendly sentence", async () => {
    const { sent, transport, reply } = fakeTransport()
    const client = createGatewayClient(transport)
    const result = client.request("combos.save", { payload: {} })
    reply({ id: sent[0]!.id, ok: false, error: "Error: Combo references an unknown provider" })
    await expect(result).rejects.toThrow("Combo references an unknown provider.")
  })

  it("gives up on a request that never gets an answer", async () => {
    const { transport } = fakeTransport()
    const client = createGatewayClient(transport)
    await expect(client.request("combos.list", { timeoutMs: 5 })).rejects.toThrow("Gateway-Lite took too long to answer. Try again.")
  })

  it("stops listening when disposed and leaves pending requests unsettled", async () => {
    const { sent, transport, reply, listeners } = fakeTransport()
    const client = createGatewayClient(transport)
    let settled = false
    client.request("combos.list", { timeoutMs: 20 }).then(() => (settled = true), () => (settled = true))
    client.dispose()
    expect(listeners()).toBe(0)
    reply({ id: sent[0]!.id, ok: true, data: [] })
    await new Promise((resolve) => setTimeout(resolve, 40))
    expect(settled).toBe(false)
  })
})

describe("friendlyGatewayError", () => {
  it("never shows a raw status, stack prefix or response body", () => {
    expect(friendlyGatewayError("Gateway-Lite request failed (500)")).toBe("Gateway-Lite could not complete that request.")
    expect(friendlyGatewayError("HTTP 404")).toBe("Gateway-Lite could not find that item. It may have been removed.")
    expect(friendlyGatewayError("Gateway-Lite request failed (401)")).toBe("Gateway-Lite refused the request. Restart CannonBolt to refresh its sign-in.")
    expect(friendlyGatewayError('{"error":{"message":"x"}}')).toBe("Gateway-Lite returned an unexpected answer.")
    expect(friendlyGatewayError("Error: TypeError: fetch failed")).toBe("Gateway-Lite is not running yet. It starts with CannonBolt; try again in a moment.")
    expect(friendlyGatewayError(new Error("connect ECONNREFUSED 127.0.0.1:20128"))).toBe("Gateway-Lite is not running yet. It starts with CannonBolt; try again in a moment.")
    expect(friendlyGatewayError("command 'cannonbolt.providers.request' not found")).toBe("The CannonBolt core extension is not running, so Gateway-Lite cannot be reached.")
    expect(friendlyGatewayError(undefined)).toBe("Gateway-Lite did not answer. Try again in a moment.")
  })

  it("keeps the gateway's own sentences, finished and short", () => {
    expect(friendlyGatewayError("Choose a combo first.")).toBe("Choose a combo first.")
    expect(friendlyGatewayError("Invalid combo id")).toBe("Invalid combo id.")
    expect(friendlyGatewayError("x".repeat(400)).length).toBeLessThanOrEqual(219)
  })
})

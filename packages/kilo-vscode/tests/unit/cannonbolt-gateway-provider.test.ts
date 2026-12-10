// kilocode_change - new file (CannonBolt AG-006): the Gateway-Lite provider module.
import { describe, expect, it } from "bun:test"
import {
  GatewayProviderSync,
  handleCannonBoltMessage,
  handleRegisterProviderModel,
  relayGatewayRequest,
  withGatewayConnected,
  type GatewayHost,
} from "../../src/cannonbolt/gateway-provider"
import { GATEWAY_KEY_REF } from "../../src/cannonbolt/gateway-key"

const KEY = "a".repeat(64)

function host(models: Array<{ id: string; name?: string }> = [{ id: "groq/llama", name: "Llama" }], ok = true) {
  const requests: Array<{ url: string; auth?: string }> = []
  const commands: unknown[][] = []
  const value: GatewayHost = {
    baseUrl: () => "http://127.0.0.1:20128/v1/",
    runCommand: async <T>(command: string, ...args: unknown[]) => {
      commands.push([command, ...args])
      if (command === "cannonbolt.gateway.agentKey") return KEY as T
      if (command === "cannonbolt.providers.request")
        return { type: "gateway.result", id: (args[0] as { id: string }).id, ok: true, data: 1 } as T
      return undefined as T
    },
    fetch: (async (url: string, init?: RequestInit) => {
      requests.push({ url, auth: (init?.headers as Record<string, string> | undefined)?.authorization })
      return new Response(JSON.stringify({ data: models }), { status: ok ? 200 : 500 })
    }) as typeof fetch,
  }
  return { host: value, requests, commands }
}

function client(options: { profile?: unknown; config?: Record<string, unknown>; overlayTarget?: boolean } = {}) {
  const updates: unknown[] = []
  const overlays: unknown[] = []
  let config = options.config ?? {}
  const value = {
    global: {
      config: {
        get: async () => ({ data: config }),
        update: async (body: { config: Record<string, unknown> }) => {
          updates.push(body.config)
          config = {
            ...config,
            provider: { ...((config.provider as object) ?? {}), ...(body.config.provider as object) },
          }
          return { data: config }
        },
      },
    },
    kilo: { profile: async () => ({ data: options.profile ?? null }) },
    config: {
      get: async () => ({ data: {} }),
      overlay: async () => ({
        data: options.overlayTarget ? { targets: { global: { path: "/g.json", revision: "r1" } } } : {},
      }),
      overlayUpdate: async (body: unknown) => {
        overlays.push(body)
        return { data: {} }
      },
    },
    experimental: {},
  }
  return { client: value as never, updates, overlays }
}

const settings = () => ({
  maxCost: 0,
  languageCommitMessage: "sync",
  claudeMigration: false,
  "agentManager.autoBranchNaming": true,
  "agentManager.branchPrefix": "",
  "agentManager.worktreePool": true,
})

describe("GatewayProviderSync", () => {
  it("writes the Gateway-Lite provider and the anonymous kilo route, with the key reference only", async () => {
    const h = host()
    const c = client()
    await new GatewayProviderSync(h.host).ensure(c.client, "/work", settings)
    expect(h.requests).toEqual([{ url: "http://127.0.0.1:20128/v1/models", auth: `Bearer ${KEY}` }])
    expect(c.updates).toHaveLength(1)
    const provider = (c.updates[0] as { provider: Record<string, any> }).provider
    expect(provider.cannonbolt).toEqual({
      npm: "@ai-sdk/openai-compatible",
      name: "CannonBolt Gateway-Lite",
      options: { baseURL: "http://127.0.0.1:20128/v1/", apiKey: GATEWAY_KEY_REF },
      models: { "groq/llama": { name: "Llama" } },
    })
    expect(provider.kilo.name).toBe("CannonBolt Gateway")
    expect(provider.kilo.models).toEqual({ "auto-max": { name: "auto-max" }, "groq/llama": { name: "Llama" } })
    expect(JSON.stringify(c.updates)).not.toContain(KEY)
  })

  it("for a signed-in account writes only Gateway-Lite and removes an old anonymous kilo route", async () => {
    const h = host()
    const c = client({
      profile: { email: "user@example.test" },
      config: { provider: { kilo: { name: "CannonBolt Gateway" } } },
      overlayTarget: true,
    })
    await new GatewayProviderSync(h.host).ensure(c.client, "/work", settings)
    expect(c.overlays).toEqual([
      {
        scope: "global",
        set: {},
        unset: [["provider", "kilo"]],
        directory: "/work",
        expected: { path: "/g.json", revision: "r1" },
      },
    ])
    expect(Object.keys((c.updates[0] as { provider: object }).provider)).toEqual(["cannonbolt"])
  })

  it("leaves a signed-in account's own kilo route alone", async () => {
    const c = client({
      profile: { email: "user@example.test" },
      config: { provider: { kilo: { name: "Kilo" } } },
      overlayTarget: true,
    })
    await new GatewayProviderSync(host().host).ensure(c.client, "/work", settings)
    expect(c.overlays).toEqual([])
  })

  it("shares one run between concurrent calls and runs again after it settles", async () => {
    const h = host()
    const c = client()
    const sync = new GatewayProviderSync(h.host)
    const first = sync.ensure(c.client, "/work", settings)
    expect(sync.ensure(c.client, "/work", settings)).toBe(first)
    await first
    await sync.ensure(c.client, "/work", settings)
    expect(c.updates).toHaveLength(2)
  })

  it("writes an empty model list when Gateway-Lite does not answer, and does nothing without a client", async () => {
    const c = client()
    await new GatewayProviderSync(host([], false).host).ensure(c.client, "/work", settings)
    expect((c.updates[0] as { provider: Record<string, any> }).provider.cannonbolt.models).toEqual({})
    await new GatewayProviderSync(host().host).ensure(null, "/work", settings)
  })
})

describe("handleRegisterProviderModel", () => {
  it("registers a Gateway-Lite model with tool calls and keeps the existing provider fields", async () => {
    const h = host()
    const c = client({
      config: {
        provider: {
          cannonbolt: {
            name: "Custom name",
            options: { baseURL: "old", apiKey: "resolved-secret", timeout: 5 },
            models: { "old/model": { name: "Old" } },
          },
        },
      },
    })
    const posted: unknown[] = []
    await handleRegisterProviderModel(
      c.client,
      h.host,
      { requestId: "r1", providerID: "cannonbolt", gatewayProviderID: "groq", modelID: "groq/new", name: "New" },
      (m) => posted.push(m),
    )
    expect(posted).toEqual([{ type: "providerModelRegistered", requestId: "r1", ok: true }])
    const provider = (c.updates[0] as { provider: Record<string, any> }).provider.cannonbolt
    expect(provider.name).toBe("Custom name")
    expect(provider.options).toEqual({ baseURL: "http://127.0.0.1:20128/v1", apiKey: GATEWAY_KEY_REF, timeout: 5 })
    expect(provider.models).toEqual({
      "old/model": { name: "Old" },
      "groq/llama": { name: "Llama", tool_call: true },
      "groq/new": { name: "New", tool_call: true },
    })
  })

  it("refuses a model outside Gateway-Lite or outside its provider", async () => {
    for (const message of [
      { requestId: "r2", providerID: "openai", gatewayProviderID: "groq", modelID: "groq/x" },
      { requestId: "r2", providerID: "cannonbolt", gatewayProviderID: "groq", modelID: "openai/x" },
      { requestId: "r2", providerID: "cannonbolt", gatewayProviderID: "", modelID: "/x" },
    ]) {
      const c = client()
      const posted: unknown[] = []
      await handleRegisterProviderModel(c.client, host().host, message, (m) => posted.push(m))
      expect(posted).toEqual([
        { type: "providerModelRegistered", requestId: "r2", ok: false, error: "Invalid Gateway-Lite model selection." },
      ])
      expect(c.updates).toEqual([])
    }
  })

  it("answers with an error when the agent client is not ready", async () => {
    const posted: unknown[] = []
    await handleRegisterProviderModel(
      null,
      host().host,
      { requestId: "r3", providerID: "cannonbolt", gatewayProviderID: "groq", modelID: "groq/x" },
      (m) => posted.push(m),
    )
    expect(posted).toEqual([
      { type: "providerModelRegistered", requestId: "r3", ok: false, error: "The Agent client is not ready." },
    ])
  })
})

describe("relayGatewayRequest", () => {
  it("passes the request to the core extension and posts its answer", async () => {
    const h = host()
    const posted: unknown[] = []
    await relayGatewayRequest(h.host, { id: "g1" }, (m) => posted.push(m))
    expect(h.commands).toEqual([["cannonbolt.providers.request", { id: "g1" }]])
    expect(posted).toEqual([{ type: "gateway.result", id: "g1", ok: true, data: 1 }])
  })

  it("posts a failure when the command throws", async () => {
    const failing: GatewayHost = {
      baseUrl: () => "",
      runCommand: async () => {
        throw new Error("no core extension")
      },
    }
    const posted: unknown[] = []
    await relayGatewayRequest(failing, { id: "g2" }, (m) => posted.push(m))
    expect(posted).toEqual([{ type: "gateway.result", id: "g2", ok: false, error: "Error: no core extension" }])
  })
})

describe("withGatewayConnected", () => {
  it("counts Gateway-Lite as connected only once it serves a model", () => {
    expect(withGatewayConnected([{ id: "cannonbolt", models: { a: {} } }], ["kilo"])).toEqual(["kilo", "cannonbolt"])
    expect(withGatewayConnected([{ id: "cannonbolt", models: { a: {} } }], ["cannonbolt"])).toEqual(["cannonbolt"])
    expect(withGatewayConnected([{ id: "cannonbolt", models: {} }], ["kilo"])).toEqual(["kilo"])
    expect(withGatewayConnected([{ id: "openai", models: { a: {} } }], [])).toEqual([])
  })
})

describe("handleCannonBoltMessage", () => {
  it("takes only CannonBolt's own messages", async () => {
    const h = host()
    const posted: unknown[] = []
    expect(
      await handleCannonBoltMessage(null, h.host, { type: "gateway.request", id: "g3" }, (m) => posted.push(m)),
    ).toBe(true)
    expect(
      await handleCannonBoltMessage(null, h.host, { type: "registerProviderModel", requestId: "r4" } as never, (m) =>
        posted.push(m),
      ),
    ).toBe(true)
    expect(await handleCannonBoltMessage(null, h.host, { type: "openSettingsTab" }, (m) => posted.push(m))).toBe(false)
    expect(posted).toEqual([
      { type: "gateway.result", id: "g3", ok: true, data: 1 },
      { type: "providerModelRegistered", requestId: "r4", ok: false, error: "Invalid Gateway-Lite model selection." },
    ])
  })
})

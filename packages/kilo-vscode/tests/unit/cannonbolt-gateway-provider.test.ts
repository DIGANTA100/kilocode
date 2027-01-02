// kilocode_change - new file (CannonBolt AG-006): the Gateway-Lite provider module.
import { describe, expect, it } from "bun:test"
import {
  GatewayProviderSync,
  handleCannonBoltMessage,
  handleRegisterProviderModel,
  relayGatewayRequest,
  watchGatewayAddress,
  withGatewayConnected,
  type GatewayHost,
} from "../../src/cannonbolt/gateway-provider"
import { GATEWAY_KEY_REF } from "../../src/cannonbolt/gateway-key"

const KEY = "a".repeat(64)

function host(
  models: Array<Record<string, unknown> & { id: string }> = [{ id: "groq/llama", name: "Llama" }],
  ok = true,
  auto?: Record<string, unknown>,
) {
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
      return new Response(JSON.stringify({ data: models, auto_max: auto }), { status: ok ? 200 : 500 })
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
    expect(provider.kilo.models).toEqual({
      "auto-max": { name: "Auto · default", attachment: false, modalities: { input: ["text"] } },
      "groq/llama": { name: "Llama" },
    })
    expect(JSON.stringify(c.updates)).not.toContain(KEY)
  })

  // IQ-005: Gateway-Lite lists the efforts it can map; they become the agent's effort choices.
  it("offers a model's reasoning efforts as choices that send that effort, and none when it lists none", async () => {
    const h = host([
      { id: "gemini/gemini-2.5-flash", name: "Gemini 2.5 Flash", reasoning_efforts: ["none", "low", "high"] },
      { id: "openai-codex/gpt-6-astra-high", name: "GPT-6 Astra High" },
      { id: "grok-build/grok-4.7", reasoning_efforts: [] },
    ])
    const c = client({ profile: { email: "a@example.com" } })
    await new GatewayProviderSync(h.host).ensure(c.client, "/work", settings)
    const models = (c.updates[0] as { provider: Record<string, any> }).provider.cannonbolt.models
    expect(models["gemini/gemini-2.5-flash"]).toEqual({
      name: "Gemini 2.5 Flash",
      reasoning: true,
      variants: {
        none: { reasoningEffort: "none" },
        low: { reasoningEffort: "low" },
        high: { reasoningEffort: "high" },
      },
    })
    expect(models["openai-codex/gpt-6-astra-high"]).toEqual({ name: "GPT-6 Astra High" })
    expect(models["grok-build/grok-4.7"]).toEqual({ name: "grok-build/grok-4.7" })
  })

  // IQ-017: Gateway-Lite's capability registry gives the agent each model's context, limits and vision.
  it("gives a model its known context, limits and image input, and nothing it does not know", async () => {
    const h = host([
      {
        id: "openai-codex/gpt-5.5",
        context_length: 400000,
        max_input_tokens: 272000,
        max_output_tokens: 128000,
        tool_call: true,
        vision: true,
      },
      { id: "codebuddy-intl/gpt-6-astra", context_length: 256000, max_output_tokens: 64000 },
      { id: "grok-build/grok-4.7", context_length: 2000000, vision: false },
      { id: "cursor/auto" },
      { id: "odd/values", context_length: -1, max_output_tokens: "128000", max_input_tokens: 9000, vision: "yes" },
    ])
    const c = client({ profile: { email: "a@example.com" } })
    await new GatewayProviderSync(h.host).ensure(c.client, "/work", settings)
    const models = (c.updates[0] as { provider: Record<string, any> }).provider.cannonbolt.models
    expect(models["openai-codex/gpt-5.5"]).toEqual({
      name: "openai-codex/gpt-5.5",
      limit: { context: 400000, input: 272000, output: 128000 },
      attachment: true,
      modalities: { input: ["text", "image"] },
    })
    expect(models["codebuddy-intl/gpt-6-astra"]).toEqual({
      name: "codebuddy-intl/gpt-6-astra",
      limit: { context: 256000, output: 64000 },
    })
    expect(models["grok-build/grok-4.7"]).toEqual({
      name: "grok-build/grok-4.7",
      limit: { context: 2000000, output: 0 },
    })
    expect(models["cursor/auto"]).toEqual({ name: "cursor/auto" })
    expect(models["odd/values"]).toEqual({ name: "odd/values" })
  })

  // AG-026: the engine sends an image only to a model known to take images, so routes have to say it.
  it("gives combos, auto models and auto-max image input when their route takes images, and takes it back", async () => {
    const sees = { attachment: true, modalities: { input: ["text", "image"] } }
    const blind = { attachment: false, modalities: { input: ["text"] } }
    const limit = { context: 0, output: 0 }
    const written = async (list: Array<Record<string, unknown> & { id: string }>, auto?: Record<string, unknown>) => {
      const c = client()
      // A route says its context too, 0 when it isn't known ("an edited combo" below)
      await new GatewayProviderSync(host(list, true, auto).host).ensure(c.client, "/work", settings)
      return (c.updates[0] as { provider: Record<string, any> }).provider.kilo.models
    }
    const on = await written([{ id: "cannonbolt/auto", name: "Auto", vision: true }, { id: "cannonbolt/mine" }], {
      vision: true,
    })
    expect(on).toEqual({
      "auto-max": { name: "Auto · default", ...sees },
      "cannonbolt/auto": { name: "Auto", limit, ...sees },
      "cannonbolt/mine": { name: "cannonbolt/mine", limit, ...blind },
    })
    // The config is merged: a route that lost its image model has to say so.
    const off = await written([{ id: "cannonbolt/auto", name: "Auto" }], {})
    expect(off).toEqual({
      "auto-max": { name: "Auto · default", ...blind },
      "cannonbolt/auto": { name: "Auto", limit, ...blind },
    })
  })

  it("leaves auto-max's saved image input alone when Gateway-Lite does not answer", async () => {
    const h = host()
    const c = client()
    const silent = { ...h.host, fetch: (async () => Promise.reject(new Error("down"))) as unknown as typeof fetch }
    await new GatewayProviderSync(silent).ensure(c.client, "/work", settings)
    expect((c.updates[0] as { provider: Record<string, any> }).provider.kilo.models).toEqual({
      "auto-max": { name: "Auto · default" },
    })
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

// IQ-018: the engine reads strict mode from the provider's options, for its own requests (titles, commit messages).
describe("strict mode", () => {
  const strictHost = (strict: unknown, answer?: unknown): GatewayHost => ({
    ...host().host,
    fetch: (async () => Response.json({ data: [{ id: "groq/llama" }], strict })) as unknown as typeof fetch,
    ...(answer === undefined ? {} : { runCommand: async <T>() => answer as T }),
  })
  const options = (c: ReturnType<typeof client>, id = "cannonbolt") =>
    (c.updates.at(-1) as { provider: Record<string, any> }).provider[id].options
  const request = (id: string, action: string) => ({ type: "gateway.request", id, action })

  it("goes into both of Gateway-Lite's providers, and is left out when the gateway doesn't say", async () => {
    for (const strict of [true, false]) {
      const c = client()
      await new GatewayProviderSync(strictHost(strict)).ensure(c.client, "/work", settings)
      for (const id of ["cannonbolt", "kilo"]) expect(options(c, id)).toMatchObject({ apiKey: GATEWAY_KEY_REF, strict })
    }
    const old = client()
    await new GatewayProviderSync(strictHost(undefined)).ensure(old.client, "/work", settings)
    expect(options(old)).not.toHaveProperty("strict")
  })

  it("is refreshed when a model is chosen", async () => {
    const c = client({ config: { provider: { cannonbolt: { options: { strict: true, timeout: 5 } } } } })
    const message = { requestId: "r", providerID: "cannonbolt", gatewayProviderID: "groq", modelID: "groq/llama" }
    await handleRegisterProviderModel(c.client, strictHost(false), message, () => {})
    expect(options(c)).toEqual({
      baseURL: "http://127.0.0.1:20128/v1",
      apiKey: GATEWAY_KEY_REF,
      timeout: 5,
      strict: false,
    })
  })

  it("reaches the engine as soon as it is switched, before the switch is answered", async () => {
    const result = { type: "gateway.result", id: "s1", ok: true, data: { strictModel: true } }
    const c = client({ config: { provider: { cannonbolt: {}, kilo: { name: "CannonBolt Gateway" } } } })
    const seen: number[] = []
    await handleCannonBoltMessage(c.client, strictHost(true, result), request("s1", "strict.set"), () =>
      seen.push(c.updates.length),
    )
    expect(c.updates).toEqual([
      { provider: { cannonbolt: { options: { strict: true } }, kilo: { options: { strict: true } } } },
    ])
    expect(seen).toEqual([1])
  })

  it("leaves a signed-in Kilo route, a failed switch and other requests alone", async () => {
    const config = { provider: { cannonbolt: {}, kilo: { name: "Kilo" } } }
    const ok = { type: "gateway.result", id: "s2", ok: true, data: { strictModel: false } }
    const signedIn = client({ config })
    await handleCannonBoltMessage(signedIn.client, strictHost(true, ok), request("s2", "strict.set"), () => {})
    expect(signedIn.updates).toEqual([{ provider: { cannonbolt: { options: { strict: false } } } }])
    for (const [action, answer] of [
      ["strict.set", { ...ok, ok: false }],
      ["strict.get", ok],
    ] as const) {
      const c = client({ config })
      const posted: unknown[] = []
      await handleCannonBoltMessage(c.client, strictHost(true, answer), request("s2", action), (m) => posted.push(m))
      expect(c.updates).toEqual([])
      expect(posted).toEqual([answer])
    }
  })

  it("still answers the switch when the engine's config can't be written", async () => {
    const result = { type: "gateway.result", id: "s3", ok: true, data: { strictModel: true } }
    const c = client({ config: { provider: { cannonbolt: {} } } })
    c.client.global.config.update = (async () => Promise.reject(new Error("disk full"))) as never
    const posted: unknown[] = []
    await handleCannonBoltMessage(c.client, strictHost(true, result), request("s3", "strict.set"), (m) =>
      posted.push(m),
    )
    expect(posted).toEqual([result])
  })
})

// A combo in use must not keep what it took before it was edited.
describe("an edited combo", () => {
  const request = (action: string) => ({ type: "gateway.request", id: "c1", action })

  it("has the agent's models read again after a change to it, once the change is answered", async () => {
    for (const action of ["combos.save", "combos.patch", "combos.remove", "models.patch"]) {
      const steps: string[] = []
      await handleCannonBoltMessage(
        client().client,
        host().host,
        request(action),
        () => steps.push("answered"),
        async () => void steps.push("read again"),
      )
      expect(steps).toEqual(["answered", "read again"])
    }
  })

  it("leaves the models alone after reading combos and after a change that failed", async () => {
    const failed: GatewayHost = {
      ...host().host,
      runCommand: async <T>() => ({ type: "gateway.result", id: "c1", ok: false, error: "no" }) as T,
    }
    for (const [action, target] of [
      ["combos.list", host().host],
      ["combos.test", host().host],
      ["combos.save", failed],
    ] as const) {
      let reads = 0
      await handleCannonBoltMessage(
        client().client,
        target,
        request(action),
        () => {},
        async () => void reads++,
      )
      expect([action, reads]).toEqual([action, 0])
    }
  })

  it("answers the change even when the models can't be read", async () => {
    const posted: unknown[] = []
    const broken = async () => Promise.reject(new Error("offline"))
    await handleCannonBoltMessage(client().client, host().host, request("combos.save"), (m) => posted.push(m), broken)
    expect(posted).toEqual([{ type: "gateway.result", id: "c1", ok: true, data: 1 }])
  })

  it("loses the context it no longer has: the config is merged, so a missing value would leave the old one", async () => {
    const written = async (models: Array<Record<string, unknown> & { id: string }>) => {
      const c = client()
      await new GatewayProviderSync(host(models).host).ensure(c.client, "/work", settings)
      return (c.updates.at(-1) as { provider: Record<string, { models: Record<string, any> }> }).provider
    }
    const known = await written([{ id: "cannonbolt/mine", context_length: 200000, max_output_tokens: 8000 }])
    expect(known.cannonbolt!.models["cannonbolt/mine"].limit).toEqual({ context: 200000, output: 8000 })
    const unknown = await written([{ id: "cannonbolt/mine" }, { id: "groq/llama" }])
    expect(unknown.cannonbolt!.models["cannonbolt/mine"].limit).toEqual({ context: 0, output: 0 })
    // A single model's own answer doesn't change with a combo, and auto-max has never said a context.
    expect(unknown.cannonbolt!.models["groq/llama"]).not.toHaveProperty("limit")
    expect(unknown.kilo!.models["auto-max"]).not.toHaveProperty("limit")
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

// AG-007: the agent follows Gateway-Lite to a new address.
function movableHost(start: string) {
  let url = start
  const listeners = new Set<() => void>()
  let holding = false
  let release: (() => void) | undefined
  const fetched: string[] = []
  const value: GatewayHost = {
    baseUrl: () => url,
    runCommand: async <T>() => KEY as T,
    onBaseUrlChange: (listener) => {
      listeners.add(listener)
      return { dispose: () => listeners.delete(listener) }
    },
    fetch: (async (target: string) => {
      fetched.push(target)
      if (holding) {
        // Only this one fetch waits; later fetches answer at once.
        holding = false
        await new Promise<void>((resolve) => (release = resolve))
      }
      return new Response(JSON.stringify({ data: [{ id: "groq/llama" }] }))
    }) as typeof fetch,
  }
  return {
    host: value,
    fetched,
    /** Changes the setting, as the core extension does when Gateway-Lite starts on a new port. */
    move(next: string) {
      url = next
      for (const listener of listeners) listener()
    },
    /** Makes the next model fetch, and only that one, wait until resume() is called. */
    hold() {
      holding = true
    },
    resume() {
      const done = release
      release = undefined
      done?.()
    },
    listeners,
  }
}

const baseUrlOf = (update: unknown) => (update as { provider: Record<string, any> }).provider.cannonbolt.options.baseURL

describe("watchGatewayAddress", () => {
  it("rewrites the agent's provider for a new port within a second", async () => {
    const gateway = movableHost("http://127.0.0.1:20128/v1")
    const c = client()
    const sync = new GatewayProviderSync(gateway.host)
    await sync.ensure(c.client, "/work", settings)
    expect(baseUrlOf(c.updates.at(-1))).toBe("http://127.0.0.1:20128/v1")

    let reconnected: Promise<void> | undefined
    const watch = watchGatewayAddress(gateway.host, () => {
      sync.reset()
      reconnected = sync.ensure(c.client, "/work", settings)
    })
    const movedAt = Date.now()
    gateway.move("http://127.0.0.1:41234/v1")
    while (!reconnected && Date.now() - movedAt < 1000) await Bun.sleep(10)
    expect(reconnected).toBeDefined()
    await reconnected
    expect(Date.now() - movedAt).toBeLessThan(1000)
    expect(baseUrlOf(c.updates.at(-1))).toBe("http://127.0.0.1:41234/v1")
    expect(gateway.fetched.at(-1)).toBe("http://127.0.0.1:41234/v1/models")
    watch.dispose()
  })

  it("reconnects once for a burst of changes, and not for an unchanged address", async () => {
    const gateway = movableHost("http://127.0.0.1:20128/v1")
    const seen: string[] = []
    const watch = watchGatewayAddress(gateway.host, (url) => seen.push(url), 20)
    gateway.move("http://127.0.0.1:20128/v1")
    await Bun.sleep(60)
    expect(seen).toEqual([])
    gateway.move("http://127.0.0.1:30001/v1")
    gateway.move("http://127.0.0.1:30002/v1")
    gateway.move("http://127.0.0.1:30003/v1")
    await Bun.sleep(60)
    expect(seen).toEqual(["http://127.0.0.1:30003/v1"])
    watch.dispose()
    expect(gateway.listeners.size).toBe(0)
    gateway.move("http://127.0.0.1:30004/v1")
    await Bun.sleep(60)
    expect(seen).toEqual(["http://127.0.0.1:30003/v1"])
  })

  it("never lets a slow run for the old address overwrite the new one", async () => {
    const gateway = movableHost("http://127.0.0.1:20128/v1")
    const c = client()
    const sync = new GatewayProviderSync(gateway.host)
    gateway.hold()
    const old = sync.ensure(c.client, "/work", settings)
    while (gateway.fetched.length === 0) await Bun.sleep(5)
    // The old run is now waiting on the old address. Gateway-Lite moves, and the new run finishes first.
    gateway.move("http://127.0.0.1:41234/v1")
    sync.reset()
    await sync.ensure(c.client, "/work", settings)
    expect(c.updates.map(baseUrlOf)).toEqual(["http://127.0.0.1:41234/v1"])
    // Then the old run wakes up: it must not write its address over the new one.
    gateway.resume()
    await old
    expect(gateway.fetched).toEqual(["http://127.0.0.1:20128/v1/models", "http://127.0.0.1:41234/v1/models"])
    expect(c.updates.map(baseUrlOf)).toEqual(["http://127.0.0.1:41234/v1"])
  })

  it("works without change events", () => {
    const { host: plain } = host()
    expect(() => watchGatewayAddress(plain, () => undefined).dispose()).not.toThrow()
  })
})

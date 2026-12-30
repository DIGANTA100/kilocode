import { afterEach, expect, test } from "bun:test"
import { LayerNode } from "@opencode-ai/core/effect/layer-node"
import { ProviderV2 } from "@opencode-ai/core/provider"
import { Effect } from "effect"
import { Env } from "@/env"
import { isExactModel, isStrictGateway } from "@/kilocode/cannonbolt-gateway"
import { Plugin } from "@/plugin/index"
import { Provider } from "@/provider/provider"
import { disposeAllInstances } from "../../fixture/fixture"
import { testEffect } from "../../lib/effect"

const originalEnv = new Map<string, string | undefined>()

const rememberEnv = (key: string) => {
  if (!originalEnv.has(key)) originalEnv.set(key, process.env[key])
}

const clearEnv = (key: string) =>
  Effect.gen(function* () {
    rememberEnv(key)
    delete process.env[key]
    yield* Env.use.remove(key)
  })

afterEach(async () => {
  for (const [key, value] of originalEnv) {
    if (value === undefined) delete process.env[key]
    else process.env[key] = value
  }
  originalEnv.clear()
  await disposeAllInstances()
})

const it = testEffect(LayerNode.compile(LayerNode.group([Provider.node, Env.node, Plugin.node])))

it.instance(
  "getSmallModel returns undefined without kilo credentials when model IDs lack family metadata",
  Effect.gen(function* () {
    for (const key of ["KILO_API_KEY", "KILO_AUTH_CONTENT", "KILO_CONFIG_CONTENT"]) {
      yield* clearEnv(key)
    }
    const model = yield* Provider.use.getSmallModel(ProviderV2.ID.make("test-provider"))
    expect(model).toBeUndefined()
  }),
  {
    config: {
      provider: {
        "test-provider": {
          name: "Test Provider",
          npm: "@ai-sdk/openai-compatible",
          models: {
            "gpt-5-nano": { release_date: "2026-01-01" },
          },
          options: { apiKey: "test-key" },
        },
        kilo: null,
      },
    },
  },
)

it.instance(
  "getSmallModel falls back to Kilo auto when the kilo provider is configured",
  Effect.gen(function* () {
    const model = yield* Provider.use.getSmallModel(ProviderV2.ID.make("test-provider"))
    expect(model).toMatchObject({ providerID: "kilo", id: "kilo-auto/small" })
  }),
  {
    config: {
      provider: {
        "test-provider": {
          name: "Test Provider",
          npm: "@ai-sdk/openai-compatible",
          models: {
            "gpt-5-nano": { release_date: "2026-01-01" },
          },
          options: { apiKey: "test-key" },
        },
        kilo: {
          options: { apiKey: "kilo-key" },
        },
      },
    },
  },
)

// kilocode_change start - CannonBolt IQ-018: strict mode keeps titles and commit messages on the picked model
const gateway = (strict: boolean, small_model?: string) => ({
  config: {
    ...(small_model ? { small_model } : {}),
    provider: {
      cannonbolt: {
        name: "CannonBolt Gateway-Lite",
        npm: "@ai-sdk/openai-compatible",
        models: { "gemini/picked": {}, "groq/small": {}, "cannonbolt/auto/fast": {} },
        options: { baseURL: "http://127.0.0.1:20128/v1", apiKey: "gateway-key", strict },
      },
      // The agent's route without an account: Gateway-Lite again, whose auto model is several models.
      kilo: { options: { baseURL: "http://127.0.0.1:20128/v1", apiKey: "gateway-key", strict } },
    },
  },
})
const small = (providerID: string) => Provider.use.getSmallModel(ProviderV2.ID.make(providerID))

it.instance(
  "getSmallModel stays on the picked model in Gateway-Lite's strict mode",
  Effect.gen(function* () {
    expect(yield* small("cannonbolt")).toBeUndefined()
    expect(yield* small("kilo")).toBeUndefined()
  }),
  gateway(true),
)

it.instance(
  "getSmallModel still uses an automatic model when strict mode is off",
  Effect.gen(function* () {
    expect(yield* small("cannonbolt")).toMatchObject({ providerID: "kilo", id: "kilo-auto/small" })
  }),
  gateway(false),
)

it.instance(
  "getSmallModel keeps an exact small model you set, in strict mode too",
  Effect.gen(function* () {
    expect(yield* small("cannonbolt")).toMatchObject({ providerID: "cannonbolt", id: "groq/small" })
  }),
  gateway(true, "cannonbolt/groq/small"),
)

it.instance(
  "getSmallModel skips a small model that is an auto model in strict mode",
  Effect.gen(function* () {
    expect(yield* small("cannonbolt")).toBeUndefined()
  }),
  gateway(true, "cannonbolt/cannonbolt/auto/fast"),
)

test("strict mode is Gateway-Lite's alone, and an exact model names one model", () => {
  const local = { strict: true, baseURL: "http://127.0.0.1:20128/v1" }
  expect(isStrictGateway("cannonbolt", local)).toBe(true)
  expect(isStrictGateway("kilo", local)).toBe(true)
  expect(isStrictGateway("kilo", { ...local, baseURL: "https://api.kilo.ai" })).toBe(false)
  expect(isStrictGateway("anthropic", local)).toBe(false)
  for (const options of [undefined, {}, { ...local, strict: "true" }])
    expect(isStrictGateway("cannonbolt", options)).toBe(false)
  for (const model of ["cannonbolt/gemini/x", "anthropic/claude", "kilo/anthropic/claude"])
    expect(isExactModel(model)).toBe(true)
  for (const model of [
    "cannonbolt/cannonbolt/mine",
    "kilo/auto-max",
    "kilo/kilo-auto/small",
    "kilo/cannonbolt/auto",
    "cannonbolt",
    "",
  ])
    expect(isExactModel(model)).toBe(false)
})
// kilocode_change end

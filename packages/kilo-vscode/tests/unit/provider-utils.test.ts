import { describe, it, expect } from "bun:test"
import {
  flattenModels,
  findModel,
  isModelValid,
  isServed,
  directModels,
} from "../../webview-ui/src/context/provider-utils"
import type { Provider } from "../../webview-ui/src/types/messages"

function makeProvider(id: string, name: string, modelIds: string[]): Provider {
  const models: Provider["models"] = {}
  for (const mid of modelIds) {
    models[mid] = { id: mid, name: mid.toUpperCase() }
  }
  return { id, name, models }
}

describe("flattenModels", () => {
  it("returns empty array for empty providers", () => {
    expect(flattenModels({})).toEqual([])
  })

  it("enriches each model with providerID and providerName", () => {
    const providers = { openai: makeProvider("openai", "OpenAI", ["gpt-4"]) }
    const models = flattenModels(providers)
    expect(models).toHaveLength(1)
    expect(models[0]!.providerID).toBe("openai")
    expect(models[0]!.providerName).toBe("OpenAI")
    expect(models[0]!.id).toBe("gpt-4")
  })

  it("flattens multiple providers", () => {
    const providers = {
      openai: makeProvider("openai", "OpenAI", ["gpt-4", "gpt-3.5"]),
      anthropic: makeProvider("anthropic", "Anthropic", ["claude-3"]),
    }
    const models = flattenModels(providers)
    expect(models).toHaveLength(3)
    const ids = models.map((m) => m.id)
    expect(ids).toContain("gpt-4")
    expect(ids).toContain("gpt-3.5")
    expect(ids).toContain("claude-3")
  })

  it("handles provider with no models", () => {
    const providers = { empty: makeProvider("empty", "Empty", []) }
    expect(flattenModels(providers)).toEqual([])
  })
})

describe("findModel", () => {
  const providers = {
    openai: makeProvider("openai", "OpenAI", ["gpt-4", "gpt-3.5"]),
    anthropic: makeProvider("anthropic", "Anthropic", ["claude-3"]),
  }
  const models = flattenModels(providers)

  it("returns undefined for null selection", () => {
    expect(findModel(models, null)).toBeUndefined()
  })

  it("finds model by providerID and modelID", () => {
    const result = findModel(models, { providerID: "openai", modelID: "gpt-4" })
    expect(result).not.toBeUndefined()
    expect(result?.id).toBe("gpt-4")
    expect(result?.providerID).toBe("openai")
  })

  it("returns undefined when providerID does not match", () => {
    expect(findModel(models, { providerID: "unknown", modelID: "gpt-4" })).toBeUndefined()
  })

  it("returns undefined when modelID does not match", () => {
    expect(findModel(models, { providerID: "openai", modelID: "unknown-model" })).toBeUndefined()
  })

  it("finds model from second provider", () => {
    const result = findModel(models, { providerID: "anthropic", modelID: "claude-3" })
    expect(result?.providerName).toBe("Anthropic")
  })

  it("returns undefined for empty model list", () => {
    expect(findModel([], { providerID: "openai", modelID: "gpt-4" })).toBeUndefined()
  })
})

describe("isModelValid", () => {
  const providers = {
    kilo: makeProvider("kilo", "Kilo Gateway", ["kilo-auto/free"]),
    openai: makeProvider("openai", "OpenAI", ["gpt-4o"]),
  }

  it("accepts a connected provider model", () => {
    expect(isModelValid(providers, ["openai"], { providerID: "openai", modelID: "gpt-4o" })).toBe(true)
  })

  it("rejects a disconnected non-kilo provider", () => {
    expect(isModelValid(providers, [], { providerID: "openai", modelID: "gpt-4o" })).toBe(false)
  })

  it("accepts kilo models when present in the catalog", () => {
    expect(isModelValid(providers, [], { providerID: "kilo", modelID: "kilo-auto/free" })).toBe(true)
  })

  it("rejects unknown models", () => {
    expect(isModelValid(providers, ["openai"], { providerID: "openai", modelID: "missing" })).toBe(false)
  })
})

// kilocode_change start - CannonBolt: pickers list only models that can answer
describe("models on the Gateway-Lite route", () => {
  const model = (id: string) => ({ id, name: id })
  const list = (...ids: string[]) => Object.fromEntries(ids.map((id) => [id, model(id)]))
  const provider = (id: string, name: string, ...ids: string[]) => ({ id, name, models: list(...ids) })
  const local = {
    kilo: provider("kilo", "CannonBolt Gateway", "auto-max", "kilo-auto/small", "groq/llama", "aion-labs/aion-3.5"),
    cannonbolt: provider("cannonbolt", "CannonBolt Gateway-Lite", "groq/llama"),
  } as unknown as Record<string, Provider>

  it("keeps the default and what Gateway-Lite serves, and drops the public catalog", () => {
    const served = Object.keys(local.kilo!.models).filter((id) => isServed(local, "kilo", id))
    expect(served).toEqual(["auto-max", "groq/llama"])
    // A saved choice that another model used to answer falls back to the default.
    expect(isModelValid(local, [], { providerID: "kilo", modelID: "aion-labs/aion-3.5" })).toBe(false)
    expect(isModelValid(local, [], { providerID: "kilo", modelID: "auto-max" })).toBe(true)
  })

  it("leaves every other provider alone", () => {
    const direct = { kilo: provider("kilo", "Kilo Gateway", "aion-labs/aion-3.5") } as unknown as typeof local
    expect(isServed(direct, "kilo", "aion-labs/aion-3.5")).toBe(true)
    expect(isServed(local, "anthropic", "claude")).toBe(true)
  })

  it("finds the models of providers the agent is connected to by itself", () => {
    const more = { ...local, google: provider("google", "Google", "gemini-3"), groq: provider("groq", "Groq", "llama") }
    const all = flattenModels(more as unknown as typeof local)
    expect(directModels(all, ["kilo", "cannonbolt", "google"]).map((item) => item.id)).toEqual(["gemini-3"])
    expect(directModels(all, ["kilo"])).toEqual([])
    const speech = all.map((item) => ({
      ...item,
      capabilities: { reasoning: false, toolcall: item.id !== "gemini-3" },
    }))
    expect(directModels(speech, ["google", "groq"]).map((item) => item.id)).toEqual(["llama"])
  })
})
// kilocode_change end

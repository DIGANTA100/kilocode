// kilocode_change - new file (CannonBolt AG-014): the consent screen names every place a project's code goes.
import { describe, expect, test } from "bun:test"
import { indexingProvider, toIndexingConfigInput, type IndexingConfig } from "../../../src/config"
import { indexingDestinations } from "../../../src/destinations"
import { CodeIndexConfigManager } from "../../../src/indexing/config-manager"

const at = (cfg: IndexingConfig, env: Record<string, string> = {}) =>
  indexingDestinations(toIndexingConfigInput(cfg), "/state/lancedb", env)

describe("default embedding provider", () => {
  test("is Ollama on this computer, and ready without a key", () => {
    expect(indexingProvider(undefined)).toBe("ollama")
    expect(indexingProvider({ enabled: true })).toBe("ollama")

    const manager = new CodeIndexConfigManager(toIndexingConfigInput({ enabled: true }))
    expect(manager.isFeatureConfigured).toBe(true)
    expect(manager.currentEmbedderProvider).toBe("ollama")
    expect(manager.currentModelDimension).toBe(768)
  })

  test("keeps the provider the user chose or set up", () => {
    expect(indexingProvider({ provider: "gemini" })).toBe("gemini")
    expect(indexingProvider({ openai: { apiKey: "key" } })).toBe("openai")
    expect(indexingProvider({ kilo: { apiKey: "key" } })).toBe("kilo")
    expect(indexingProvider({ openai: {} })).toBe("ollama")
  })
})

describe("indexingDestinations", () => {
  test("by default nothing leaves this computer and nothing needs agreement", () => {
    expect(at({})).toEqual({
      embeddings: { name: "Ollama", reach: "here", place: "localhost:11434", model: "nomic-embed-text" },
      store: { name: "LanceDB", reach: "here", place: "/state/lancedb" },
      agree: [],
    })
  })

  test("names a cloud provider's host and model", () => {
    const result = at({ provider: "openai", openai: { apiKey: "key" } })
    expect(result.embeddings).toEqual({
      name: "OpenAI",
      reach: "away",
      place: "api.openai.com",
      model: "text-embedding-3-small",
    })
    expect(result.agree).toEqual(["https://api.openai.com"])
  })

  test("follows the address the OpenAI SDK reads from the environment", () => {
    const result = at({ provider: "openai" }, { OPENAI_BASE_URL: "https://proxy.example.com/v1" })
    expect(result.embeddings.place).toBe("proxy.example.com")
    expect(result.agree).toEqual(["https://proxy.example.com"])
  })

  test("every cloud provider needs agreement", () => {
    const cloud = [
      "kilo",
      "openai",
      "gemini",
      "mistral",
      "vercel-ai-gateway",
      "bedrock",
      "openrouter",
      "voyage",
    ] as const
    for (const provider of cloud) {
      const result = at({ provider, bedrock: { region: "eu-west-1" } })
      expect(result.embeddings.reach).toBe("away")
      expect(result.agree).toHaveLength(1)
    }
    expect(at({ provider: "bedrock", bedrock: { region: "eu-west-1" } }).embeddings.place).toBe(
      "bedrock-runtime.eu-west-1.amazonaws.com",
    )
  })

  test("an OpenAI-compatible server on this computer may pass code on, so it needs agreement too", () => {
    const result = at({ provider: "openai-compatible", "openai-compatible": { baseUrl: "http://127.0.0.1:20128/v1" } })
    expect(result.embeddings).toMatchObject({ reach: "server", place: "127.0.0.1:20128" })
    expect(result.agree).toEqual(["http://127.0.0.1:20128"])
  })

  test("only loopback addresses count as this computer", () => {
    const reach = (baseUrl: string) => at({ provider: "ollama", ollama: { baseUrl } }).embeddings.reach
    for (const url of ["http://localhost:11434", "http://127.0.0.1:11434", "http://127.9.9.9", "http://[::1]:11434"]) {
      expect(reach(url)).toBe("here")
    }
    for (const url of [
      "http://192.168.1.20:11434",
      "https://localhost.example.com",
      "http://127.0.0.1.example.com",
      "http://localhost@evil.example.com",
      "http://",
    ]) {
      expect(reach(url)).toBe("away")
    }
  })

  test("a remote Qdrant store needs agreement, and never shows the credentials in its address", () => {
    const login = ["user", "pass"].join(":")
    const result = at({ vectorStore: "qdrant", qdrant: { url: `https://${login}@qdrant.example.com:6333/x` } })
    expect(result.embeddings.reach).toBe("here")
    expect(result.store).toEqual({ name: "Qdrant", reach: "away", place: "qdrant.example.com:6333" })
    expect(result.agree).toEqual(["https://qdrant.example.com:6333"])
    expect(at({ vectorStore: "qdrant", qdrant: { url: "localhost:6333" } }).agree).toEqual([])
    expect(at({ vectorStore: "qdrant" }).store.place).toBe("localhost:6333")
  })

  test("shows a custom index folder", () => {
    expect(at({ lancedb: { directory: "D:/index" } }).store.place).toBe("D:/index")
  })
})

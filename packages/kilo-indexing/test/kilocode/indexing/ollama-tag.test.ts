// kilocode_change - new file (CannonBolt): an Ollama model is known under the name `ollama list` shows, with its tag
import { describe, expect, test } from "bun:test"
import { resolveEmbeddingProfile } from "../../../src/indexing/embedding-profile"
import { getModelDimension, getModelQueryPrefix, getModelScoreThreshold } from "../../../src/indexing/model-registry"

describe("an Ollama model with its tag", () => {
  test("is the model without it", () => {
    for (const [id, dimension] of [
      ["nomic-embed-text:latest", 768],
      ["nomic-embed-text:v1.5", 768],
      ["mxbai-embed-large:335m", 1024],
      ["all-minilm:l6-v2", 384],
    ] as const) {
      // The index keeps the name as it was given
      expect(resolveEmbeddingProfile("ollama", id)).toEqual({ provider: "ollama", modelId: id, dimension })
      expect(getModelScoreThreshold("ollama", id)).toBe(0.3)
    }
  })

  test("keeps a size that was set by hand", () => {
    expect(resolveEmbeddingProfile("ollama", "nomic-embed-text:latest", 256)?.dimension).toBe(256)
  })

  test("is still unknown when the model is", () => {
    expect(resolveEmbeddingProfile("ollama", "some-model:latest")).toBeUndefined()
    expect(resolveEmbeddingProfile("ollama", "nomic-embed-text-v2-moe:latest")).toBeUndefined()
  })

  test("says nothing about other providers, where a colon is part of the name", () => {
    expect(getModelDimension("bedrock", "amazon.titan-embed-text-v2:0")).toBe(1024)
    expect(getModelDimension("bedrock", "amazon.titan-embed-text-v2")).toBeUndefined()
    expect(getModelDimension("openai", "text-embedding-3-small:latest")).toBeUndefined()
  })

  test("is searched as it was indexed: the question prefix belongs to the exact name", () => {
    expect(getModelQueryPrefix("ollama", "nomic-embed-text")).toBe("search_query: ")
    expect(getModelQueryPrefix("ollama", "nomic-embed-text:latest")).toBeUndefined()
  })
})

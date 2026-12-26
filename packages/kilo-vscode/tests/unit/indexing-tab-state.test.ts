import { describe, expect, it } from "bun:test"
import {
  indexingConfig,
  indexingConsented,
  indexingDescription,
  indexingEnabled,
  indexingEnabledInherited,
  indexingFlow,
  indexingInheritance,
  indexingNotes,
  indexingSource,
  indexingUpdate,
} from "../../webview-ui/src/components/settings/indexing-tab-state"

describe("indexing tab scope state", () => {
  it("uses the global value when project enablement is inherited", () => {
    expect(indexingEnabled("project", { enabled: true }, {})).toBe(true)
    expect(indexingEnabled("project", { enabled: false }, {})).toBe(false)
    expect(indexingEnabledInherited("project", { enabled: true }, {})).toBe(true)
    expect(indexingEnabledInherited("project", { enabled: false }, {})).toBe(true)
  })

  it("uses explicit project overrides", () => {
    expect(indexingEnabled("project", { enabled: true }, { enabled: false })).toBe(false)
    expect(indexingEnabled("project", { enabled: false }, { enabled: true })).toBe(true)
    expect(indexingEnabledInherited("project", { enabled: true }, { enabled: false })).toBe(false)
  })

  it("ignores project values in global scope", () => {
    const global = { enabled: false, provider: "openai" as const, openai: { apiKey: "global" } }
    const project = { enabled: true, provider: "ollama" as const, ollama: { baseUrl: "http://project" } }

    expect(indexingEnabled("global", global, project)).toBe(false)
    expect(indexingEnabledInherited("global", global, {})).toBe(false)
    expect(indexingConfig("global", global, project)).toEqual(global)
  })

  it("keeps inherited values out of project updates", () => {
    expect(
      indexingUpdate(
        "project",
        { enabled: true, provider: "openai", openai: { apiKey: "global" } },
        { qdrant: { url: "http://project" } },
        { enabled: false },
      ),
    ).toEqual({ enabled: false, qdrant: { url: "http://project" } })
  })

  it("preserves explicit null overrides and recursively inherits undefined leaves", () => {
    expect(
      indexingConfig(
        "project",
        {
          model: "global-model",
          dimension: 1024,
          qdrant: { url: "http://global", apiKey: "global-secret" },
        },
        {
          model: null,
          dimension: null,
          qdrant: { url: "http://project", apiKey: undefined },
        },
      ),
    ).toEqual({
      model: null,
      dimension: null,
      qdrant: { url: "http://project", apiKey: "global-secret" },
    })
  })

  it("classifies inherited and partially inherited fields", () => {
    const global = {
      provider: "openai-compatible" as const,
      model: "global-model",
      dimension: 1024,
      "openai-compatible": { baseUrl: "https://global.test", apiKey: "secret" },
    }
    const project = {
      model: null,
      "openai-compatible": { baseUrl: "https://project.test" },
    }

    expect(indexingInheritance("project", global, project, [["provider"]])).toBe("inherited")
    expect(indexingInheritance("project", global, project, [["model"]])).toBe("none")
    expect(indexingInheritance("project", global, project, [["dimension"]])).toBe("inherited")
    expect(
      indexingInheritance("project", global, project, [
        ["openai-compatible", "baseUrl"],
        ["openai-compatible", "apiKey"],
      ]),
    ).toBe("partial")
    expect(indexingInheritance("global", global, project, [["provider"]])).toBe("none")
    expect(indexingInheritance("project", {}, {}, [["vectorStore"]])).toBe("none")
    expect(indexingSource("project", global, project, [["provider"]])).toBe("global")
    expect(indexingSource("project", global, project, [["model"]])).toBe("local")
    expect(
      indexingSource("project", global, project, [
        ["openai-compatible", "baseUrl"],
        ["openai-compatible", "apiKey"],
      ]),
    ).toBe("mixed")
    expect(indexingSource("project", {}, {}, [["vectorStore"]])).toBe("default")
    expect(indexingSource("global", global, project, [["provider"]])).toBe("none")
    expect(indexingDescription("Configure this value.", "inherited")).toBe(
      "Configure this value. Inherited from global config.",
    )
  })

  it("merges inherited values with project overrides", () => {
    expect(
      indexingConfig(
        "project",
        {
          enabled: true,
          provider: "openai",
          model: "global-model",
          vectorStore: "qdrant",
          openai: { apiKey: "global" },
          qdrant: { url: "http://global", apiKey: "global-secret" },
        },
        { provider: "ollama", qdrant: { url: "http://project" } },
      ),
    ).toEqual({
      enabled: true,
      provider: "ollama",
      model: "global-model",
      vectorStore: "qdrant",
      openai: { apiKey: "global" },
      qdrant: { url: "http://project", apiKey: "global-secret" },
    })
  })

  it("replaces inherited file extensions with a project allowlist", () => {
    const global = { fileExtensions: [".ts", ".tsx"] }

    expect(indexingConfig("project", global, {}).fileExtensions).toEqual([".ts", ".tsx"])
    expect(indexingConfig("project", global, { fileExtensions: [".php"] }).fileExtensions).toEqual([".php"])
    expect(indexingInheritance("project", global, {}, [["fileExtensions"]])).toBe("inherited")
    expect(indexingInheritance("project", global, { fileExtensions: [".php"] }, [["fileExtensions"]])).toBe("none")
  })
})

// CannonBolt AG-014
describe("what indexing sends where", () => {
  const local = {
    embeddings: { name: "Ollama", reach: "here", place: "localhost:11434", model: "nomic-embed-text" },
    store: { name: "LanceDB", reach: "here", place: "/state/lancedb" },
    agree: [],
  } as const
  const cloud = {
    embeddings: { name: "OpenAI", reach: "away", place: "api.openai.com", model: "text-embedding-3-small" },
    store: { name: "Qdrant", reach: "away", place: "qdrant.example.com" },
    agree: ["https://api.openai.com", "https://qdrant.example.com"],
  } as const
  const mutable = (value: typeof local | typeof cloud) => ({ ...value, agree: [...value.agree] })

  it("says that a local model and index keep everything on this computer", () => {
    expect(indexingFlow(mutable(local))).toEqual([
      {
        what: "settings.indexing.sent.code",
        where: "settings.indexing.sent.here",
        reach: "here",
        place: "localhost:11434",
        detail: "Ollama · nomic-embed-text · localhost:11434",
      },
      {
        what: "settings.indexing.sent.index",
        where: "settings.indexing.sent.here",
        reach: "here",
        place: "/state/lancedb",
        detail: "LanceDB · /state/lancedb",
      },
    ])
    expect(indexingNotes(mutable(local))).toEqual(["settings.indexing.sent.ignored", "settings.indexing.sent.download"])
  })

  it("names the host that gets the code, and warns that secrets aren't hidden", () => {
    const rows = indexingFlow(mutable(cloud))
    expect(rows.map((row) => [row.where, row.place, row.detail])).toEqual([
      ["settings.indexing.sent.away", "api.openai.com", "OpenAI · text-embedding-3-small"],
      ["settings.indexing.sent.away", "qdrant.example.com", "Qdrant"],
    ])
    expect(indexingNotes(mutable(cloud))).toEqual(["settings.indexing.sent.ignored", "settings.indexing.sent.secrets"])
  })

  it("shows indexing as off when the settings send code somewhere the user hasn't agreed to", () => {
    expect(indexingConsented(false, [], mutable(local))).toBe(false)
    expect(indexingConsented(true, [], mutable(local))).toBe(true)
    expect(indexingConsented(true, [], undefined)).toBe(true)
    expect(indexingConsented(true, [], mutable(cloud))).toBe(false)
    expect(indexingConsented(true, ["https://api.openai.com"], mutable(cloud))).toBe(false)
    expect(indexingConsented(true, [...cloud.agree], mutable(cloud))).toBe(true)
  })
})

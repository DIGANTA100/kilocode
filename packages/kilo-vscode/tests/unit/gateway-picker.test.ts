import { describe, expect, it } from "bun:test"
import {
  ADD_GROUP,
  capabilityNote,
  DEFAULT_OPTION,
  gatewayPickerOptions,
  selectionLabel,
  tokenCount,
  type PickerAuto,
  type PickerCombo,
} from "../../src/shared/gateway-picker"
import { gatewayAddableModelOptions, gatewayAgentModelOptions } from "../../src/shared/provider-models"

const providers = [
  {
    id: "groq",
    friendlyName: "Groq",
    accounts: [
      { enabled: true, hasKey: true },
      { enabled: true, hasKey: true },
    ],
    models: [
      { id: "llama-3.3-70b", name: "Llama 3.3 70B", verified: true, agentEnabled: true, chatEligible: true },
      { id: "untested", verified: false, agentEnabled: true, chatEligible: true },
    ],
  },
  {
    id: "gemini",
    friendlyName: "Google AI Studio",
    accounts: [{ enabled: true, hasKey: true }],
    models: [{ id: "models/gemini-2.5-pro", verified: true, agentEnabled: true, chatEligible: true }],
  },
]
const combos: PickerCombo[] = [
  {
    id: "fast",
    name: "Fast chain",
    strategy: "priority",
    steps: [
      { provider: "groq", model: "llama-3.3-70b" },
      { provider: "gemini", pattern: "*" },
    ],
  },
  {
    id: "off",
    name: "Switched off",
    enabled: false,
    strategy: "priority",
    steps: [{ provider: "groq", pattern: "*" }],
  },
  { id: "spread", name: "Spread", strategy: "round-robin", steps: [{ provider: "gemini", pattern: "*" }] },
]

describe("gateway model picker options", () => {
  const models = gatewayAgentModelOptions(providers)

  it("lists enabled combos first, then tested models grouped by provider", () => {
    const options = gatewayPickerOptions(models, combos, "")
    expect(options.map((option) => option.modelID)).toEqual([
      "cannonbolt/fast",
      "cannonbolt/spread",
      "groq/llama-3.3-70b",
      "gemini/models/gemini-2.5-pro",
    ])
    expect(options[0]).toEqual({
      kind: "combo",
      modelID: "cannonbolt/fast",
      gatewayProviderID: "cannonbolt",
      name: "Fast chain",
      detail: "Priority · 2 steps",
      group: "Combos",
      note: "Fail over between providers",
    })
    expect(options[1]!.detail).toBe("Round robin · 1 step")
    expect(options[2]).toMatchObject({
      kind: "model",
      gatewayProviderID: "groq",
      name: "Llama 3.3 70B",
      group: "Groq",
      note: "2 connected",
    })
    expect(options[3]!.name).toBe("gemini-2.5-pro")
  })

  it("matches every search word against names, ids and providers", () => {
    expect(gatewayPickerOptions(models, combos, "llama").map((option) => option.modelID)).toEqual([
      "groq/llama-3.3-70b",
    ])
    expect(gatewayPickerOptions(models, combos, "google pro").map((option) => option.modelID)).toEqual([
      "gemini/models/gemini-2.5-pro",
    ])
    expect(gatewayPickerOptions(models, combos, "  CHAIN ").map((option) => option.modelID)).toEqual([
      "cannonbolt/fast",
    ])
    expect(gatewayPickerOptions(models, combos, "switched")).toEqual([])
  })

  it("registers combos under the cannonbolt gateway provider, which the extension accepts", () => {
    // KiloProvider only registers a model whose id starts with `${gatewayProviderID}/`.
    for (const option of gatewayPickerOptions(models, combos, "", gatewayAddableModelOptions(withTested))) {
      expect(option.modelID.startsWith(`${option.gatewayProviderID}/`)).toBe(true)
    }
  })

  it("offers tested models that are not in Agent yet last, under their own heading", () => {
    const options = gatewayPickerOptions(models, combos, "", gatewayAddableModelOptions(withTested))
    expect(options.map((option) => option.kind)).toEqual(["combo", "combo", "model", "model", "add"])
    expect(options[4]).toEqual({
      kind: "add",
      modelID: "groq/qwen-3-32b",
      gatewayProviderID: "groq",
      name: "Qwen 3 32B",
      detail: "Groq · qwen-3-32b",
      group: ADD_GROUP,
      note: "Tested on your accounts",
      providerModel: "qwen-3-32b",
    })
    expect(
      gatewayPickerOptions(models, combos, "qwen", gatewayAddableModelOptions(withTested)).map((option) => option.kind),
    ).toEqual(["add"])
  })

  // IQ-017: Gateway-Lite's capability registry says what each catalog model can take.
  it("shows a model's known context window and image input after its id, and nothing unknown", () => {
    const known = [
      {
        id: "codebuddy-intl",
        friendlyName: "CodeBuddy Intl",
        accounts: [{ enabled: true, hasKey: true }],
        models: [
          {
            id: "hy4-preview",
            name: "Hy4-Preview",
            verified: true,
            agentEnabled: true,
            chatEligible: true,
            known: { context: 256000, output: 64000, vision: true },
          },
          {
            id: "gpt-6-astra",
            verified: true,
            agentEnabled: true,
            chatEligible: true,
            known: { context: 1000000, output: 64000 },
          },
          { id: "unknown", verified: true, agentEnabled: true, chatEligible: true },
          { id: "tested", verified: true, agentEnabled: false, chatEligible: true, known: { context: 131072 } },
        ],
      },
    ]
    const options = gatewayPickerOptions(gatewayAgentModelOptions(known), [], "", gatewayAddableModelOptions(known))
    expect(options.map((option) => option.detail)).toEqual([
      "hy4-preview · 256K context · images",
      "gpt-6-astra · 1M context",
      "unknown",
      "CodeBuddy Intl · tested · 128K context",
    ])
    expect(gatewayPickerOptions(gatewayAgentModelOptions(known), [], "images").map((o) => o.modelID)).toEqual([
      "codebuddy-intl/hy4-preview",
    ])
    expect(tokenCount(1050000)).toBe("1.05M")
    expect(tokenCount(2000000)).toBe("2M")
    expect(tokenCount(400000)).toBe("400K")
    expect(tokenCount(512)).toBe("512")
    // binary sizes as their makers say them, the same as in Providers
    expect([128000, 131072, 200000, 262144, 1048576, 2097152].map(tokenCount)).toEqual([
      "128K",
      "128K",
      "200K",
      "256K",
      "1M",
      "2M",
    ])
    expect(capabilityNote({ id: "x", known: { vision: false, tools: true } })).toBe("")
  })

  // GW-049: Gateway-Lite's `GET /admin/auto` lists the auto models it can serve now.
  const autos: PickerAuto[] = [
    {
      id: "cannonbolt/auto",
      name: "Auto",
      description: "Balances health, quota, speed and tool calling across your Agent models",
    },
    { id: "cannonbolt/auto/fast", name: "Auto · fast", description: "The Agent model that answers fastest" },
  ]

  it("lists the auto models first, under Auto, with what each picks", () => {
    const options = gatewayPickerOptions(models, combos, "", [], autos)
    expect(options.map((option) => option.modelID)).toEqual([
      "cannonbolt/auto",
      "cannonbolt/auto/fast",
      "cannonbolt/fast",
      "cannonbolt/spread",
      "groq/llama-3.3-70b",
      "gemini/models/gemini-2.5-pro",
    ])
    expect(options[1]).toEqual({
      kind: "auto",
      modelID: "cannonbolt/auto/fast",
      gatewayProviderID: "cannonbolt",
      name: "Auto · fast",
      detail: "The Agent model that answers fastest",
      group: "Auto",
      note: "CannonBolt picks the model",
    })
    // Choosing one sends its id as is; the extension registers it under the cannonbolt provider.
    for (const option of options) expect(option.modelID.startsWith(`${option.gatewayProviderID}/`)).toBe(true)
    expect(gatewayPickerOptions(models, combos, "fastest", [], autos).map((option) => option.modelID)).toEqual([
      "cannonbolt/auto/fast",
    ])
    // Nothing Gateway-Lite didn't list, and nothing that isn't an auto model.
    expect(gatewayPickerOptions(models, [], "", [], [])[0]!.kind).toBe("model")
    const odd = [{ id: "groq/llama-3.3-70b", name: "Odd", description: "x" }]
    expect(gatewayPickerOptions(models, [], "", [], odd).some((option) => option.kind === "auto")).toBe(false)
  })

  it("starts with the agent's default, which a search finds too, unless strict mode leaves it out", () => {
    const options = gatewayPickerOptions(models, combos, "", [], autos, true)
    expect(options[0]).toEqual(DEFAULT_OPTION)
    expect(options[0]).toMatchObject({ kind: "default", modelID: "auto-max", gatewayProviderID: "kilo", group: "Auto" })
    // One heading for both: the picker groups by it.
    expect(options[1]).toMatchObject({ group: DEFAULT_OPTION.group, note: DEFAULT_OPTION.note })
    expect(gatewayPickerOptions(models, combos, "default", [], autos, true)).toEqual([DEFAULT_OPTION])
    expect(gatewayPickerOptions(models, [], "").some((option) => option.kind === "default")).toBe(false)
  })

  it("lists models the agent reaches by itself apart from Gateway-Lite's, before those to add", () => {
    const direct = [{ id: "gemini-3", name: "Gemini 3", providerID: "google", providerName: "Google" }]
    const options = gatewayPickerOptions(models, [], "", [], [], false, direct)
    expect(options.at(-1)).toEqual({
      kind: "direct",
      modelID: "gemini-3",
      gatewayProviderID: "google",
      name: "Gemini 3",
      detail: "gemini-3",
      group: "Google (direct)",
      note: "Not through Gateway-Lite",
    })
    const add = gatewayPickerOptions([], [], "", models, [], false, direct).map((option) => option.kind)
    expect(add.indexOf("direct")).toBe(0)
  })

  it("names an auto selection by its name, and by its id when Gateway-Lite no longer lists it", () => {
    expect(selectionLabel("cannonbolt/auto/fast", providers, combos, autos)).toBe("Auto · fast")
    expect(selectionLabel("cannonbolt/auto/vision", providers, combos, autos)).toBe("auto/vision")
  })

  it("names a selection the picker no longer lists in words", () => {
    expect(selectionLabel("cannonbolt/fast", providers, combos)).toBe("Fast chain")
    expect(selectionLabel("cannonbolt/gone", providers, combos)).toBe("gone")
    expect(selectionLabel("groq/llama-3.3-70b", providers, combos)).toBe("Groq · Llama 3.3 70B")
    expect(selectionLabel("gemini/models/gemini-9", providers, combos)).toBe("Google AI Studio · gemini-9")
    expect(selectionLabel("antigravity/gemini-3.1-flash-lite", providers, combos)).toBe(
      "antigravity · gemini-3.1-flash-lite",
    )
    expect(selectionLabel("plain", providers, combos)).toBe("plain")
  })
})

const withTested = providers.map((provider) =>
  provider.id === "groq"
    ? {
        ...provider,
        models: [
          ...provider.models,
          { id: "qwen-3-32b", name: "Qwen 3 32B", verified: true, agentEnabled: false, chatEligible: true },
        ],
      }
    : provider,
)

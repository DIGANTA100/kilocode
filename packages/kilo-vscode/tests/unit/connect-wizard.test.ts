// kilocode_change - new file (CannonBolt PV-014): the connect wizard's guide, steps and test-and-add choices
import { describe, expect, it } from "bun:test"
import { fixture } from "../fixtures/run"
import {
  accountsAdded,
  accountsWithKey,
  answeredInAgent,
  connectedSince,
  connectGuide,
  countText,
  keyFormProblem,
  methodText,
  modelsToAdd,
  stepLabels,
  testableModels,
  WIZARD_STEPS,
  WIZARD_TEST_LIMIT,
  wizardResultText,
  wizardTestModels,
  type WizardModel,
} from "../../webview-ui/agent-manager/connect-wizard"

// Gateway-Lite's built-in providers (cannonbolt-gateway/registry/providers.json), with how each connects.
const REGISTRY: Array<{ id: string; friendlyName: string; type: string; authStyle: string; method: string }> = [
  {
    id: "codebuddy-intl",
    friendlyName: "CodeBuddy Intl",
    type: "openai-compatible",
    authStyle: "bearer",
    method: "device",
  },
  { id: "openai-codex", friendlyName: "OpenAI Codex", type: "openai-compatible", authStyle: "bearer", method: "oauth" },
  { id: "grok-build", friendlyName: "Grok Build", type: "openai-compatible", authStyle: "bearer", method: "device" },
  { id: "gemini", friendlyName: "Gemini", type: "openai-compatible", authStyle: "bearer", method: "key" },
  { id: "antigravity", friendlyName: "Antigravity", type: "openai-compatible", authStyle: "bearer", method: "oauth" },
  { id: "openrouter", friendlyName: "OpenRouter", type: "openai-compatible", authStyle: "bearer", method: "key" },
  { id: "groq", friendlyName: "Groq", type: "openai-compatible", authStyle: "bearer", method: "key" },
  { id: "cerebras", friendlyName: "Cerebras", type: "openai-compatible", authStyle: "bearer", method: "key" },
  { id: "nvidia", friendlyName: "NVIDIA", type: "openai-compatible", authStyle: "bearer", method: "key" },
  { id: "mistral", friendlyName: "Mistral", type: "openai-compatible", authStyle: "bearer", method: "key" },
  {
    id: "github-copilot",
    friendlyName: "GitHub Copilot",
    type: "openai-compatible",
    authStyle: "bearer",
    method: "device",
  },
  { id: "cursor", friendlyName: "Cursor", type: "openai-compatible", authStyle: "bearer", method: "oauth" },
  { id: "github", friendlyName: "GitHub Models", type: "openai-compatible", authStyle: "bearer", method: "key" },
  { id: "ollama", friendlyName: "Ollama", type: "local", authStyle: "none", method: "local" },
  { id: "lmstudio", friendlyName: "LM Studio", type: "local", authStyle: "none", method: "local" },
  { id: "custom", friendlyName: "Custom", type: "openai-compatible", authStyle: "bearer", method: "key" },
]

// The official page for a key or a sign-up, by provider: the host each provider's own docs name.
const KEY_PAGES: Record<string, string> = {
  gemini: "https://aistudio.google.com/apikey",
  openrouter: "https://openrouter.ai/keys",
  groq: "https://console.groq.com/keys",
  cerebras: "https://cloud.cerebras.ai",
  nvidia: "https://build.nvidia.com",
  mistral: "https://console.mistral.ai/api-keys",
  ollama: "https://ollama.com",
  lmstudio: "https://lmstudio.ai",
}

describe("connectGuide", () => {
  it("says how every built-in provider connects, what it gives and what it costs", () => {
    for (const provider of REGISTRY) {
      const guide = connectGuide(provider)
      expect(guide.method, provider.id).toBe(provider.method as never)
      expect(guide.gives.length, provider.id).toBeGreaterThan(10)
      expect(guide.cost.length, provider.id).toBeGreaterThan(5)
    }
  })

  it("links each key provider and local runtime to its official page, and only those", () => {
    for (const provider of REGISTRY) {
      const page = connectGuide(provider).keyPage
      expect(page?.url, provider.id).toBe(KEY_PAGES[provider.id])
      if (page) {
        expect(new URL(page.url).protocol, provider.id).toBe("https:")
        expect(page.label.length, provider.id).toBeGreaterThan(5)
      }
    }
  })

  it("warns that GitHub Models is retired", () => {
    expect(connectGuide(REGISTRY.find((provider) => provider.id === "github")!).note).toContain("retired")
  })

  it("connects a provider it doesn't know with a key, or locally when it needs no key", () => {
    expect(connectGuide({ id: "acme", friendlyName: "Acme", type: "openai-compatible", authStyle: "bearer" })).toEqual({
      method: "key",
      gives: "Acme's models.",
      cost: "Set by Acme.",
    })
    expect(connectGuide({ id: "jan", friendlyName: "Jan", type: "local", authStyle: "none" }).method).toBe("local")
    expect(connectGuide({ id: "box", friendlyName: "Box", authStyle: "none" }).method).toBe("local")
  })
})

describe("wizard steps", () => {
  it("runs About, the connect step, then Test and add", () => {
    expect(WIZARD_STEPS).toEqual(["about", "connect", "test"])
    expect(stepLabels("key")).toEqual({ about: "About", connect: "Add key", test: "Test and add" })
    expect(stepLabels("oauth").connect).toBe("Sign in")
    expect(stepLabels("device").connect).toBe("Sign in")
    expect(stepLabels("local").connect).toBe("Find it")
  })

  it("says how each method connects, and where a credential goes", () => {
    expect(methodText("oauth")).toContain("Sign in")
    expect(methodText("device")).toContain("code")
    expect(methodText("key")).toContain("API key")
    expect(methodText("local")).toContain("this PC")
    for (const method of ["oauth", "device", "key"] as const) expect(methodText(method)).toContain("Gateway-Lite keeps")
  })

  it("sees a new account with a credential as a finished connect step", () => {
    const before = { accounts: [{ hasKey: true }, { hasKey: false }] }
    expect(accountsWithKey(before)).toBe(1)
    expect(accountsWithKey(undefined)).toBe(0)
    expect(connectedSince(1, before)).toBe(false)
    expect(connectedSince(1, { accounts: [...before.accounts, { hasKey: true }] })).toBe(true)
    expect(connectedSince(1, { accounts: [...before.accounts, { hasKey: false }] })).toBe(false)
  })

  it("counts models in plain words", () => {
    expect(countText(1, "model")).toBe("1 model")
    expect(countText(0, "model")).toBe("0 models")
    expect(countText(12, "tested model")).toBe("12 tested models")
  })

  it("saves a key without a label, never without the key", () => {
    expect(keyFormProblem({ secret: "  " })).toBe("Paste the API key to continue.")
    expect(keyFormProblem({ secret: "k-1" })).toBeUndefined()
  })
})

describe("test and add", () => {
  const model = (id: string, extra: Partial<WizardModel> = {}): WizardModel => ({ id, ...extra })

  it("tests chat models, and one Gemini 4 Hydrogen level on Antigravity", () => {
    const models = [
      model("a"),
      model("embed", { chatEligible: false }),
      model("gemini-4-hydrogen"),
      model("gemini-4-hydrogen-high"),
      model("gemini-4-hydrogen-low"),
    ]
    expect(testableModels({ id: "openrouter", models }).map((item) => item.id)).toEqual([
      "a",
      "gemini-4-hydrogen",
      "gemini-4-hydrogen-high",
      "gemini-4-hydrogen-low",
    ])
    expect(testableModels({ id: "antigravity", models }).map((item) => item.id)).toEqual([
      "a",
      "gemini-4-hydrogen-high",
    ])
  })

  it("tests at most WIZARD_TEST_LIMIT models, visible ones first", () => {
    const many = Array.from({ length: 30 }, (_, index) => model(`m${index}`, { visible: index >= 5 }))
    const tested = wizardTestModels({ id: "openrouter", models: many })
    expect(WIZARD_TEST_LIMIT).toBe(12)
    expect(tested).toHaveLength(12)
    expect(tested[0]!.id).toBe("m5")
    expect(tested.every((item) => item.visible !== false)).toBe(true)
    expect(
      wizardTestModels({ id: "groq", models: [model("x", { visible: false }), model("y")] }).map((item) => item.id),
    ).toEqual(["y", "x"])
  })

  it("offers the tested models that passed and aren't in Agent yet", () => {
    const provider = {
      models: [
        model("passed"),
        model("verified-before", { verified: true }),
        model("failed"),
        model("already", { verified: true, agentEnabled: true }),
        model("untested", { verified: true }),
        model("not-chat", { verified: true, chatEligible: false }),
      ],
    }
    const tested = ["passed", "verified-before", "failed", "already", "not-chat"]
    expect(modelsToAdd(provider, tested, (id) => id === "passed").map((item) => item.id)).toEqual([
      "passed",
      "verified-before",
    ])
  })

  it("does not call a working key a failure when its models are already in Agent (GW-038)", () => {
    const provider = {
      models: [
        { id: "a", agentEnabled: true, verified: true },
        { id: "b", agentEnabled: true, verified: true },
        { id: "embed", agentEnabled: true, chatEligible: false },
        { id: "new" },
      ],
    }
    const tested = provider.models.map((item) => item.id)
    const by =
      (...accounts: string[]) =>
      () => ({ ok: true, accounts })
    expect(answeredInAgent(provider, tested, by("old", "new"), ["new"])).toBe(2)
    expect(answeredInAgent(provider, ["a"], by("new"), ["new"])).toBe(1)
    // Only the key that was here before works: the new one is refused, and that must not be hidden.
    expect(answeredInAgent(provider, tested, by("old"), ["new"])).toBe(0)
    expect(answeredInAgent(provider, tested, () => ({ ok: false }), ["new"])).toBe(0)
    expect(answeredInAgent(provider, tested, () => undefined, ["new"])).toBe(0)
    // A runtime on this PC has no account.
    expect(answeredInAgent(provider, tested, () => ({ ok: true }), [])).toBe(2)
    const accounts = [
      { id: "old", hasKey: true },
      { id: "waiting", hasKey: false },
      { id: "new", hasKey: true },
    ]
    expect(accountsAdded(["old"], { accounts })).toEqual(["new"])
    expect(accountsAdded([], undefined)).toEqual([])
    expect(wizardResultText(2, 0, 2)).toBe("2 of 2 tested models answered. They are already in Agent.")
    expect(wizardResultText(2, 0, 1)).toBe("1 of 2 tested models answered. It is already in Agent.")
    expect(wizardResultText(4, 2, 1)).toBe("3 of 4 tested models answered. 1 is already in Agent. Add the rest:")
    expect(wizardResultText(4, 2, 0)).toBe("2 of 4 tested models answered. Add them to Agent:")
    expect(wizardResultText(1, 0, 0)).toStartWith("None of the 1 tested model answered. Check the credential")
  })

  it(
    "says so in the Providers window, and still names a refused key (GW-038)",
    () => fixture("connect-wizard-in-agent"),
    60_000,
  )
})

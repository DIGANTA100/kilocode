import { describe, expect, it } from "bun:test"
import {
  comboFromDraft,
  comboTemplates,
  draftFromCombo,
  draftFromTemplate,
  draftProblems,
  duplicateCombo,
  emptyDraft,
  emptyStep,
  exportCombos,
  parseComboImport,
  slugify,
  stepModelChoices,
  stepShares,
  uniqueId,
  usableProviders,
} from "../../webview-ui/agent-manager/control-center/combo-draft"
import type { Combo, GatewayProvider } from "../../webview-ui/agent-manager/control-center/types"

const account = (id: string, enabled = true, hasKey = true) => ({ id, label: id, enabled, hasKey })
const providers: GatewayProvider[] = [
  {
    id: "groq",
    friendlyName: "Groq",
    enabled: true,
    accounts: [account("g1"), account("g2", false)],
    models: [
      { id: "llama-70b", verified: true, agentEnabled: true, chatEligible: true },
      { id: "llama-8b", verified: false, chatEligible: true },
      { id: "whisper", chatEligible: false },
      { id: "hidden", visible: false, verified: true, agentEnabled: true, chatEligible: true },
    ],
  },
  { id: "gemini", friendlyName: "Gemini", enabled: true, accounts: [account("m1")], models: [{ id: "gemini-pro", verified: true, agentEnabled: true, chatEligible: true }] },
  { id: "off", friendlyName: "Off", enabled: false, accounts: [account("o1")], models: [{ id: "x", verified: true, agentEnabled: true, chatEligible: true }] },
  { id: "nokey", friendlyName: "No key", enabled: true, accounts: [account("n1", true, false)], models: [{ id: "y", verified: true, agentEnabled: true, chatEligible: true }] },
]

describe("combo drafts", () => {
  it("turns names into ids and avoids ids already taken", () => {
    expect(slugify("Fast & Cheap!")).toBe("fast-cheap")
    expect(slugify("  Café Résumé  ")).toBe("cafe-resume")
    expect(slugify("***")).toBe("")
    expect(uniqueId("fast", ["fast", "fast-2"])).toBe("fast-3")
    expect(uniqueId("", [])).toBe("combo")
  })

  it("round-trips a combo through the editor without adding or losing fields", () => {
    const combo: Combo = {
      id: "deep",
      name: "Deep",
      description: "Careful work",
      enabled: false,
      strategy: "weighted",
      steps: [
        { provider: "groq", model: "llama-70b", accountIds: ["g1"], requires: { tools: "A", vision: true, contextK: 128 }, weight: 70 },
        { provider: "gemini", pattern: "gemini-*", weight: 30 },
        { provider: "groq", model: "llama-*" },
      ],
    }
    const draft = draftFromCombo(combo)
    expect(draft.steps.map((step) => step.mode)).toEqual(["model", "pattern", "pattern"])
    expect(draft.steps[2]!.pattern).toBe("llama-*")
    expect(comboFromDraft(draft)).toEqual({ ...combo, steps: [combo.steps[0]!, combo.steps[1]!, { provider: "groq", pattern: "llama-*" }] })
  })

  // GW-018: the response cache is switched per combo, off unless the user turns it on.
  it("keeps a combo's response cache setting through the editor, an export and a copy", () => {
    const combo: Combo = {
      id: "kept",
      name: "Kept",
      strategy: "priority",
      steps: [{ provider: "groq", model: "llama-70b" }],
      cache: true,
    }
    const draft = draftFromCombo(combo)
    expect(draft.cache).toBe(true)
    expect(comboFromDraft(draft)).toEqual(combo)
    draft.cache = false
    expect(comboFromDraft(draft)).not.toHaveProperty("cache")
    expect(emptyDraft().cache).toBe(false)
    expect(draftFromCombo({ ...combo, cache: undefined }).cache).toBe(false)
    expect(parseComboImport(exportCombos([combo])).combos).toEqual([combo])
    expect(parseComboImport(JSON.stringify([{ ...combo, cache: "yes" }])).combos[0]).not.toHaveProperty("cache")
    expect(duplicateCombo(combo, ["kept"]).cache).toBe(true)
  })

  // GW-043: saving replaces the whole combo in Gateway-Lite, so the editor must carry failoverOn403
  // through, or every save and every import turns it off.
  it("keeps a combo's move-on-after-403 setting through the editor, an export, an import and a copy", () => {
    const combo: Combo = {
      id: "lenient",
      name: "Lenient",
      strategy: "priority",
      steps: [{ provider: "groq", model: "llama-70b" }],
      failoverOn403: true,
    }
    const draft = draftFromCombo(combo)
    expect(draft.failoverOn403).toBe(true)
    expect(comboFromDraft(draft)).toEqual(combo)
    draft.failoverOn403 = false
    expect(comboFromDraft(draft)).not.toHaveProperty("failoverOn403")
    expect(emptyDraft().failoverOn403).toBe(false)
    expect(draftFromCombo({ ...combo, failoverOn403: undefined }).failoverOn403).toBe(false)
    const [template] = comboTemplates(providers)
    expect(draftFromTemplate(template!, []).failoverOn403).toBe(false)
    expect(parseComboImport(exportCombos([combo])).combos).toEqual([combo])
    expect(parseComboImport(JSON.stringify([{ ...combo, failoverOn403: "yes" }])).combos[0]).not.toHaveProperty(
      "failoverOn403",
    )
    expect(duplicateCombo(combo, ["lenient"]).failoverOn403).toBe(true)
    // Both settings travel together.
    const both: Combo = { ...combo, cache: true }
    expect(comboFromDraft(draftFromCombo(both))).toEqual(both)
    expect(parseComboImport(exportCombos([both])).combos).toEqual([both])
  })

  it("leaves weights out unless the combo is weighted, and drops empty fields", () => {
    const draft = emptyDraft()
    draft.id = " quick "
    draft.name = " Quick "
    draft.description = "   "
    draft.steps = [{ ...emptyStep("groq", "llama-70b"), weight: "40", tools: "any" }]
    expect(comboFromDraft(draft)).toEqual({ id: "quick", name: "Quick", strategy: "priority", steps: [{ provider: "groq", model: "llama-70b", requires: { tools: true } }] })
  })

  it("reports what Gateway-Lite would refuse before saving", () => {
    const draft = emptyDraft()
    draft.id = "Bad Id"
    draft.steps = [emptyStep(), { ...emptyStep("groq"), mode: "pattern" }, { ...emptyStep("groq", "llama-70b"), accountIds: ["gone"], contextK: "-1" }]
    const problems = draftProblems(draft, providers)
    expect(problems.map((problem) => problem.field)).toEqual(["name", "id", "step:0", "step:0", "step:1", "step:2", "step:2"])
    expect(problems.find((problem) => problem.field === "step:2" && /pinned account/.test(problem.message))).toBeTruthy()
    draft.id = "taken"
    expect(draftProblems(draft, providers, ["taken"]).find((problem) => problem.field === "id")?.message).toBe("Another combo already uses this ID.")
  })

  it("needs one positive weight once any weight is set", () => {
    const draft = { ...emptyDraft(), id: "w", name: "W", strategy: "weighted" as const, steps: [{ ...emptyStep("groq", "llama-70b"), weight: "0" }, emptyStep("gemini", "gemini-pro")] }
    expect(draftProblems(draft, providers).map((problem) => problem.message)).toEqual(["Give at least one step a weight above 0."])
    draft.steps[1]!.weight = "150"
    expect(draftProblems(draft, providers).map((problem) => problem.message)).toEqual(["Weight must be a number from 0 to 100."])
  })

  it("shares first attempts by weight, or evenly when no weight is set", () => {
    expect(stepShares([{ weight: "" }, { weight: "" }])).toEqual([0.5, 0.5])
    expect(stepShares([{ weight: "3" }, { weight: "1" }, { weight: "" }])).toEqual([0.75, 0.25, 0])
    expect(stepShares([{ weight: "0" }])).toEqual([0])
    expect(stepShares([])).toEqual([])
  })

  it("offers switched-on providers with a usable account, and their visible chat models", () => {
    expect(usableProviders(providers).map((provider) => provider.id)).toEqual(["groq", "gemini"])
    expect(stepModelChoices(providers[0]).map((model) => model.id)).toEqual(["llama-70b", "llama-8b"])
    expect(stepModelChoices(undefined)).toEqual([])
  })

  it("offers a runtime on this PC once its models are known: it has no accounts", () => {
    const models = [{ id: "qwen3:8b", verified: true, agentEnabled: true, chatEligible: true }]
    const ollama = { id: "ollama", friendlyName: "Ollama", type: "local", enabled: true, accounts: [], models }
    const list = [ollama, { ...ollama, id: "lmstudio", models: [] }, { ...ollama, id: "jan", enabled: false }]
    expect(usableProviders(list).map((provider) => provider.id)).toEqual(["ollama"])
    const [template] = comboTemplates(list)
    expect(template!.steps).toEqual([{ provider: "ollama", model: "qwen3:8b" }])
    expect(draftProblems(draftFromTemplate(template!, []), list)).toEqual([])
  })

  it("builds templates from tested models, one provider per step", () => {
    const templates = comboTemplates(providers)
    expect(templates.map((template) => template.strategy)).toEqual(["priority", "round-robin", "fastest", "quota-aware"])
    expect(templates[0]!.steps).toEqual([{ provider: "groq", model: "llama-70b" }, { provider: "gemini", model: "gemini-pro" }])
    expect(comboTemplates([providers[2]!, providers[3]!])).toEqual([])
    const draft = draftFromTemplate(templates[0]!, ["resilient"])
    expect(draft.id).toBe("resilient-2")
    expect(draftProblems(draft, providers)).toEqual([])
  })

  it("duplicates a combo switched off, under a free id", () => {
    const copy = duplicateCombo({ id: "fast", name: "Fast", strategy: "priority", steps: [{ provider: "groq", model: "llama-70b" }] }, ["fast", "fast-copy"])
    expect(copy).toMatchObject({ id: "fast-copy-2", name: "Fast copy", enabled: false })
  })

  it("imports what it exported and explains what it skipped", () => {
    const combos: Combo[] = [{ id: "fast", name: "Fast", strategy: "priority", steps: [{ provider: "groq", model: "llama-70b" }] }]
    expect(parseComboImport(exportCombos(combos))).toEqual({ combos, skipped: [] })
    const mixed = parseComboImport(JSON.stringify([{ id: "Nope", name: "Bad" }, { id: "ok", strategy: "odd", steps: [{ provider: "groq", pattern: "*" }] }, { id: "nostep", name: "Empty", steps: [] }]))
    expect(mixed.combos).toEqual([{ id: "ok", name: "ok", strategy: "priority", steps: [{ provider: "groq", pattern: "*" }] }])
    expect(mixed.skipped).toEqual(['"Bad" has no valid ID.', '"Empty" has a step without a provider and model.'])
    expect(parseComboImport("{oops").skipped).toEqual(["The file is not valid JSON."])
    expect(parseComboImport('{"other":1}').skipped).toEqual(["The file does not contain any combos."])
  })
})

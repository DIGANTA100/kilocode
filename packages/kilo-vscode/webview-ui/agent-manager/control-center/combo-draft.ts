/**
 * The combo editor's working copy. A draft keeps every field as the user typed it;
 * `comboFromDraft` turns it into the definition Gateway-Lite stores, and
 * `draftProblems` checks it the way the gateway will, so mistakes show before saving.
 */
import { isLocalProvider } from "../../../src/shared/provider-models"
import type { Combo, ComboStep, ComboStrategy, GatewayProvider, ToolGrade } from "./types"

export type ToolNeed = "" | "any" | ToolGrade

export interface StepDraft {
  /** Stable key for list rendering; not saved. */
  key: string
  provider: string
  mode: "model" | "pattern"
  model: string
  pattern: string
  /** Empty: every account of the provider may serve. */
  accountIds: string[]
  tools: ToolNeed
  vision: boolean
  contextK: string
  weight: string
}

export interface ComboDraft {
  id: string
  name: string
  description: string
  enabled: boolean
  /** Move on after a 403 instead of stopping and marking the account banned. */
  failoverOn403: boolean
  /** Reuse answers to repeated requests (Gateway-Lite's response cache). */
  cache: boolean
  strategy: ComboStrategy
  steps: StepDraft[]
}

export const COMBO_ID_PATTERN = /^[a-z0-9][a-z0-9_-]{0,63}$/
export const DESCRIPTION_LIMIT = 280

let keyCounter = 0
const nextKey = () => `step-${Date.now().toString(36)}-${(++keyCounter).toString(36)}`

export function emptyStep(provider = "", model = ""): StepDraft {
  return { key: nextKey(), provider, mode: "model", model, pattern: "", accountIds: [], tools: "", vision: false, contextK: "", weight: "" }
}

export function emptyDraft(): ComboDraft {
  return {
    id: "",
    name: "",
    description: "",
    enabled: true,
    failoverOn403: false,
    cache: false,
    strategy: "priority",
    steps: [emptyStep()],
  }
}

/** A readable name made into a combo id: "Fast & Cheap!" → "fast-cheap". */
export function slugify(name: string): string {
  return name
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48)
    .replace(/-+$/, "")
}

/** `base`, or `base-2`, `base-3`… when that id is taken. */
export function uniqueId(base: string, taken: Iterable<string>): string {
  const used = new Set(taken)
  const root = base || "combo"
  if (!used.has(root)) return root
  for (let index = 2; ; index++) {
    const candidate = `${root.slice(0, 60)}-${index}`
    if (!used.has(candidate)) return candidate
  }
}

function toolNeed(tools: boolean | ToolGrade | undefined): ToolNeed {
  if (tools === true) return "any"
  if (tools === "A" || tools === "B" || tools === "C") return tools
  return ""
}

export function draftFromCombo(combo: Combo): ComboDraft {
  return {
    id: combo.id,
    name: combo.name,
    description: combo.description ?? "",
    enabled: combo.enabled !== false,
    failoverOn403: combo.failoverOn403 === true,
    cache: combo.cache === true,
    strategy: combo.strategy,
    steps: combo.steps.map((step) => ({
      key: nextKey(),
      provider: step.provider,
      mode: step.model && !step.model.includes("*") ? "model" : "pattern",
      model: step.model && !step.model.includes("*") ? step.model : "",
      pattern: step.pattern ?? (step.model?.includes("*") ? step.model : ""),
      accountIds: [...(step.accountIds ?? [])],
      tools: toolNeed(step.requires?.tools),
      vision: step.requires?.vision === true,
      contextK: step.requires?.contextK !== undefined ? String(step.requires.contextK) : "",
      weight: typeof step.weight === "number" ? String(step.weight) : "",
    })),
  }
}

/** The definition Gateway-Lite stores. Unset fields are left out rather than saved empty. */
export function comboFromDraft(draft: ComboDraft): Combo {
  const description = draft.description.trim()
  return {
    id: draft.id.trim(),
    name: draft.name.trim(),
    ...(description ? { description } : {}),
    ...(draft.enabled ? {} : { enabled: false }),
    strategy: draft.strategy,
    steps: draft.steps.map((step) => {
      const requires: NonNullable<ComboStep["requires"]> = {}
      if (step.tools === "any") requires.tools = true
      else if (step.tools) requires.tools = step.tools
      if (step.vision) requires.vision = true
      if (step.contextK.trim()) requires.contextK = Number(step.contextK)
      const result: ComboStep = { provider: step.provider }
      if (step.mode === "model") result.model = step.model
      else result.pattern = step.pattern.trim()
      if (step.accountIds.length) result.accountIds = [...step.accountIds]
      if (Object.keys(requires).length) result.requires = requires
      if (draft.strategy === "weighted" && step.weight.trim()) result.weight = Number(step.weight)
      return result
    }),
    ...(draft.failoverOn403 ? { failoverOn403: true } : {}),
    ...(draft.cache ? { cache: true } : {}),
  }
}

export interface DraftProblem {
  /** `id`, `name`, `description`, `steps`, or `step:<index>`. */
  field: string
  message: string
}

/** Everything Gateway-Lite would refuse, plus routes that could never be served. */
export function draftProblems(draft: ComboDraft, providers: GatewayProvider[], takenIds: Iterable<string> = []): DraftProblem[] {
  const problems: DraftProblem[] = []
  const id = draft.id.trim()
  if (!draft.name.trim()) problems.push({ field: "name", message: "Give the combo a name." })
  if (!id) problems.push({ field: "id", message: "Give the combo an ID." })
  else if (!COMBO_ID_PATTERN.test(id)) problems.push({ field: "id", message: "Use lowercase letters, digits, dashes and underscores, starting with a letter or digit." })
  else if (new Set(takenIds).has(id)) problems.push({ field: "id", message: "Another combo already uses this ID." })
  if (draft.description.trim().length > DESCRIPTION_LIMIT) problems.push({ field: "description", message: `Keep the description under ${DESCRIPTION_LIMIT} characters.` })
  if (draft.steps.length === 0) problems.push({ field: "steps", message: "Add at least one step." })
  draft.steps.forEach((step, index) => {
    const field = `step:${index}`
    const provider = providers.find((item) => item.id === step.provider)
    if (!step.provider) problems.push({ field, message: "Choose a provider." })
    else if (!provider) problems.push({ field, message: "This provider is no longer available." })
    if (step.mode === "model" && !step.model) problems.push({ field, message: "Choose a model." })
    if (step.mode === "pattern" && !step.pattern.trim()) problems.push({ field, message: "Enter a model pattern, such as gpt-4* or * for any model." })
    if (step.contextK.trim()) {
      const value = Number(step.contextK)
      if (!Number.isFinite(value) || value <= 0) problems.push({ field, message: "Minimum context must be a number of thousands of tokens above 0." })
    }
    if (draft.strategy === "weighted" && step.weight.trim()) {
      const value = Number(step.weight)
      if (!Number.isFinite(value) || value < 0 || value > 100) problems.push({ field, message: "Weight must be a number from 0 to 100." })
    }
    if (provider && step.accountIds.some((accountId) => !provider.accounts.some((account) => account.id === accountId))) {
      problems.push({ field, message: "A pinned account was removed. Choose the accounts again." })
    }
  })
  if (draft.strategy === "weighted" && draft.steps.some((step) => step.weight.trim()) && !draft.steps.some((step) => Number(step.weight) > 0)) {
    problems.push({ field: "steps", message: "Give at least one step a weight above 0." })
  }
  return problems
}

/** Each step's share of first attempts under the weighted strategy. */
export function stepShares(steps: Array<{ weight: string }>): number[] {
  const weights = steps.map((step) => (step.weight.trim() ? Math.max(0, Number(step.weight) || 0) : undefined))
  if (weights.every((weight) => weight === undefined)) return steps.map(() => (steps.length ? 1 / steps.length : 0))
  const total = weights.reduce<number>((sum, weight) => sum + (weight ?? 0), 0)
  return weights.map((weight) => (total > 0 ? (weight ?? 0) / total : 0))
}

/** Models a step can pin: visible chat models, tested ones first. */
export function stepModelChoices(provider: GatewayProvider | undefined) {
  if (!provider) return []
  return provider.models
    .filter((model) => model.visible !== false && model.chatEligible !== false)
    .sort((a, b) => Number(b.verified === true) - Number(a.verified === true) || (a.name ?? a.id).localeCompare(b.name ?? b.id))
}

export const connectedAccounts = (provider: GatewayProvider) => provider.accounts.filter((account) => account.enabled && account.hasKey)

/** Providers worth offering in a step: switched on, with a usable account or running on this PC. */
export const usableProviders = (providers: GatewayProvider[]) =>
  providers.filter(
    (provider) => provider.enabled !== false && (connectedAccounts(provider).length > 0 || isLocalProvider(provider)),
  )

export interface ComboTemplate {
  id: string
  name: string
  strategy: ComboStrategy
  summary: string
  steps: Array<{ provider: string; model: string }>
}

/** Starting points built from the models the user has tested and added to Agent. */
export function comboTemplates(providers: GatewayProvider[]): ComboTemplate[] {
  const picks = usableProviders(providers)
    .map((provider) => ({
      provider: provider.id,
      models: provider.models.filter((model) => model.verified === true && model.agentEnabled === true && model.visible !== false && model.chatEligible !== false),
    }))
    .filter((entry) => entry.models.length > 0)
  if (picks.length === 0) return []
  // One model per provider spreads the risk; with a single provider, use two of its models.
  const steps = picks.length > 1
    ? picks.slice(0, 3).map((entry) => ({ provider: entry.provider, model: entry.models[0]!.id }))
    : picks[0]!.models.slice(0, 2).map((model) => ({ provider: picks[0]!.provider, model: model.id }))
  return [
    { id: "resilient", name: "Resilient chain", strategy: "priority", summary: "Your best model first, with automatic fallbacks when it fails or runs out.", steps },
    { id: "balanced", name: "Load balancer", strategy: "round-robin", summary: "Spreads requests evenly so no single account hits its limits.", steps },
    { id: "fastest", name: "Fastest responder", strategy: "fastest", summary: "Starts every request with whichever step has been answering quickest.", steps },
    { id: "quota", name: "Quota saver", strategy: "quota-aware", summary: "Starts with the step that has the most quota left this window.", steps },
  ]
}

export function draftFromTemplate(template: ComboTemplate, takenIds: Iterable<string>): ComboDraft {
  return {
    id: uniqueId(template.id, takenIds),
    name: template.name,
    description: template.summary,
    enabled: true,
    failoverOn403: false,
    cache: false,
    strategy: template.strategy,
    steps: template.steps.map((step) => emptyStep(step.provider, step.model)),
  }
}

/** A copy of a combo under a new id and name, turned off until the user has checked it. */
export function duplicateCombo(combo: Combo, takenIds: Iterable<string>): Combo {
  const copy = structuredClone(combo)
  return { ...copy, id: uniqueId(`${combo.id.slice(0, 56)}-copy`, takenIds), name: `${combo.name} copy`, enabled: false }
}

export const EXPORT_KIND = "cannonbolt.combos"

/** The file the Export button writes: versioned, so a later build can read it. */
export function exportCombos(combos: Combo[]): string {
  return JSON.stringify({ kind: EXPORT_KIND, version: 1, combos }, null, 2)
}

export interface ImportResult {
  combos: Combo[]
  /** One friendly line per combo that could not be read. */
  skipped: string[]
}

/** Reads an export file, or a bare array of combos. Never throws. */
export function parseComboImport(text: string): ImportResult {
  let value: unknown
  try {
    value = JSON.parse(text)
  } catch {
    return { combos: [], skipped: ["The file is not valid JSON."] }
  }
  const list = Array.isArray(value)
    ? value
    : value && typeof value === "object" && Array.isArray((value as { combos?: unknown }).combos)
      ? (value as { combos: unknown[] }).combos
      : undefined
  if (!list) return { combos: [], skipped: ["The file does not contain any combos."] }
  const combos: Combo[] = []
  const skipped: string[] = []
  list.forEach((item, index) => {
    const combo = item as Partial<Combo> | null
    const label = typeof combo?.name === "string" && combo.name ? `"${combo.name}"` : `Combo ${index + 1}`
    if (!combo || typeof combo !== "object" || typeof combo.id !== "string" || !COMBO_ID_PATTERN.test(combo.id)) {
      skipped.push(`${label} has no valid ID.`)
      return
    }
    if (!Array.isArray(combo.steps) || combo.steps.length === 0 || combo.steps.some((step) => !step || typeof step.provider !== "string" || (!step.model && !step.pattern))) {
      skipped.push(`${label} has a step without a provider and model.`)
      return
    }
    combos.push({
      id: combo.id,
      name: typeof combo.name === "string" && combo.name.trim() ? combo.name.trim() : combo.id,
      ...(typeof combo.description === "string" && combo.description.trim() ? { description: combo.description.trim().slice(0, DESCRIPTION_LIMIT) } : {}),
      ...(combo.enabled === false ? { enabled: false } : {}),
      strategy: ["priority", "round-robin", "weighted", "quota-aware", "fastest"].includes(combo.strategy as string) ? (combo.strategy as ComboStrategy) : "priority",
      steps: combo.steps,
      ...(combo.failoverOn403 === true ? { failoverOn403: true } : {}),
      ...(combo.cache === true ? { cache: true } : {}),
    })
  })
  return { combos, skipped }
}

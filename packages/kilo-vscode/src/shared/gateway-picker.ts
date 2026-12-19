/**
 * Options for the Gateway-Lite model picker: enabled combos first, then the tested provider
 * models agents may use, then tested models that one choice adds to Agent. Pure, so the
 * picker's contents and search are unit tested.
 */
import type { GatewayAgentModelOption, GatewayModelForAgent, GatewayProviderForAgent } from "./provider-models"

export interface PickerCombo {
  id: string
  name: string
  description?: string
  enabled?: boolean
  strategy: string
  steps: Array<{ provider: string; model?: string; pattern?: string }>
}

export interface PickerOption {
  /** combo: a Gateway-Lite combo. model: in Agent already. add: tested, added to Agent when chosen. */
  kind: "combo" | "model" | "add"
  /** The Agent model id: `cannonbolt/<combo>` or `<provider>/<model>`. */
  modelID: string
  /** The gateway provider the model is registered under: `cannonbolt` for a combo. */
  gatewayProviderID: string
  name: string
  /** Second line: how a combo routes, or the provider's model id and what is known about it. */
  detail: string
  /** Heading the option is listed under. */
  group: string
  /** Short note next to the heading. */
  note: string
  /** The model's id at its provider, for models only. */
  providerModel?: string
}

export const ADD_GROUP = "Add to Agent"

const strategyNames: Record<string, string> = {
  priority: "Priority",
  "round-robin": "Round robin",
  weighted: "Weighted",
  "quota-aware": "Quota aware",
  fastest: "Fastest",
}

const modelName = (model: { id: string; name?: string }) => model.name ?? model.id.replace(/^(?:models\/)+/, "")

/** A token count in a few characters: 131072 -> "131K", 1050000 -> "1.05M". */
export function tokenCount(tokens: number): string {
  if (tokens >= 1_000_000) return `${Number((tokens / 1_000_000).toFixed(2))}M`
  return `${Math.round(tokens / 1000)}K`
}

/**
 * IQ-017: what Gateway-Lite knows about a model, after its id on the second line: its context
 * window and whether it takes images. Nothing is said about what nobody has checked.
 */
export function capabilityNote(model: GatewayModelForAgent): string {
  const notes = [
    ...(model.known?.context ? [`${tokenCount(model.known.context)} context`] : []),
    ...(model.known?.vision ? ["images"] : []),
  ]
  return notes.map((note) => ` · ${note}`).join("")
}

export function gatewayPickerOptions(
  models: GatewayAgentModelOption[],
  combos: PickerCombo[],
  query: string,
  addable: GatewayAgentModelOption[] = [],
): PickerOption[] {
  const comboOptions: PickerOption[] = combos
    .filter((combo) => combo.enabled !== false && combo.steps.length > 0)
    .map((combo) => ({
      kind: "combo",
      modelID: `cannonbolt/${combo.id}`,
      gatewayProviderID: "cannonbolt",
      name: combo.name,
      detail: `${strategyNames[combo.strategy] ?? combo.strategy} · ${combo.steps.length} step${combo.steps.length === 1 ? "" : "s"}`,
      group: "Combos",
      note: "Fail over between providers",
    }))
  const modelOptions: PickerOption[] = models.map((option) => ({
    kind: "model",
    modelID: option.selection.modelID,
    gatewayProviderID: option.providerId,
    name: modelName(option.model),
    detail: `${option.model.id}${capabilityNote(option.model)}`,
    group: option.providerName,
    note: `${option.connectedAccounts} connected`,
    providerModel: option.model.id,
  }))
  const addOptions: PickerOption[] = addable.map((option) => ({
    kind: "add",
    modelID: option.selection.modelID,
    gatewayProviderID: option.providerId,
    name: modelName(option.model),
    detail: `${option.providerName} · ${option.model.id}${capabilityNote(option.model)}`,
    group: ADD_GROUP,
    note: "Tested on your accounts",
    providerModel: option.model.id,
  }))
  const all = [...comboOptions, ...modelOptions, ...addOptions]
  const terms = query.trim().toLowerCase().split(/\s+/).filter(Boolean)
  if (!terms.length) return all
  return all.filter((option) => {
    const text = `${option.name} ${option.detail} ${option.group} ${option.modelID}`.toLowerCase()
    return terms.every((term) => text.includes(term))
  })
}

/**
 * Words for a Gateway-Lite model id the picker no longer lists, such as a combo that was
 * switched off or a model whose account was removed: `Antigravity · gemini-3.1-flash-lite`.
 */
export function selectionLabel(modelID: string, providers: GatewayProviderForAgent[], combos: PickerCombo[]): string {
  const [head = "", ...rest] = modelID.split("/")
  const tail = rest.join("/")
  if (!tail) return modelID
  if (head === "cannonbolt") return combos.find((combo) => combo.id === tail)?.name ?? tail
  const provider = providers.find((entry) => entry.id === head)
  const model = provider?.models.find((entry) => entry.id === tail)
  return `${provider?.friendlyName ?? head} · ${model ? modelName(model) : tail.replace(/^(?:models\/)+/, "")}`
}

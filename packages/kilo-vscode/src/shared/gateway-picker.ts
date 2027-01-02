/**
 * Options for the Gateway-Lite model picker: the auto models Gateway-Lite can serve now, enabled
 * combos, then the tested provider models agents may use, then tested models that one choice
 * adds to Agent. Pure, so the picker's contents and search are unit tested.
 */
import { KILO_AUTO } from "./provider-model"
import type { GatewayAgentModelOption, GatewayModelForAgent, GatewayProviderForAgent } from "./provider-models"

export interface PickerCombo {
  id: string
  name: string
  description?: string
  enabled?: boolean
  strategy: string
  steps: Array<{ provider: string; model?: string; pattern?: string }>
}

/** GW-049: an auto model Gateway-Lite lists (`GET /admin/auto`): it picks among the Agent models. */
export interface PickerAuto {
  /** `cannonbolt/auto`, `cannonbolt/auto/fast` and so on. */
  id: string
  name: string
  description: string
}

export interface PickerOption {
  /** default: the agent's own start, CannonBolt's provider order. auto: Gateway-Lite picks the model. combo: a Gateway-Lite combo. model: in Agent already. direct: at a provider the agent is connected to by itself. add: tested, added to Agent when chosen. */
  kind: "default" | "auto" | "combo" | "model" | "direct" | "add"
  /** The Agent model id: `cannonbolt/auto...`, `cannonbolt/<combo>` or `<provider>/<model>`. */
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

/** A model of a provider the agent reaches by itself, not through Gateway-Lite. */
export interface PickerDirect {
  id: string
  name?: string
  providerID: string
  providerName: string
}

/** What an agent uses until something else is picked. It is always there, so it needs no adding. */
export const DEFAULT_OPTION: PickerOption = {
  kind: "default",
  modelID: KILO_AUTO.modelID,
  gatewayProviderID: KILO_AUTO.providerID,
  name: "Auto · default",
  detail: "Tries your connected providers in CannonBolt's order",
  group: "Auto",
  note: "CannonBolt picks the model",
}

const strategyNames: Record<string, string> = {
  priority: "Priority",
  "round-robin": "Round robin",
  weighted: "Weighted",
  "quota-aware": "Quota aware",
  fastest: "Fastest",
}

const modelName = (model: { id: string; name?: string }) => model.name ?? model.id.replace(/^(?:models\/)+/, "")

/**
 * A token count in a few characters, as its maker says it: 128000 and 131072 -> "128K", 1048576 -> "1M",
 * 1050000 -> "1.05M".
 */
export function tokenCount(tokens: number): string {
  if (tokens < 1000) return String(tokens)
  const binary = tokens % 1000 !== 0 && tokens % 1024 === 0
  if (binary) return tokens % 1_048_576 === 0 ? `${tokens / 1_048_576}M` : `${tokens / 1024}K`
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
  autos: PickerAuto[] = [],
  start = false,
  direct: PickerDirect[] = [],
): PickerOption[] {
  const autoOptions: PickerOption[] = autos
    .filter((auto) => auto.id.startsWith("cannonbolt/auto"))
    .map((auto) => ({
      kind: "auto",
      modelID: auto.id,
      gatewayProviderID: "cannonbolt",
      name: auto.name,
      detail: auto.description,
      group: "Auto",
      note: DEFAULT_OPTION.note,
    }))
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
    note: option.local ? "On this PC" : `${option.connectedAccounts} connected`,
    providerModel: option.model.id,
  }))
  const directOptions: PickerOption[] = direct.map((model) => ({
    kind: "direct",
    modelID: model.id,
    gatewayProviderID: model.providerID,
    name: modelName(model),
    detail: model.id,
    group: `${model.providerName} (direct)`,
    note: "Not through Gateway-Lite",
  }))
  const addOptions: PickerOption[] = addable.map((option) => ({
    kind: "add",
    modelID: option.selection.modelID,
    gatewayProviderID: option.providerId,
    name: modelName(option.model),
    detail: `${option.providerName} · ${option.model.id}${capabilityNote(option.model)}`,
    group: ADD_GROUP,
    note: option.local ? "Tested on this PC" : "Tested on your accounts",
    providerModel: option.model.id,
  }))
  const all = [
    ...(start ? [DEFAULT_OPTION] : []),
    ...autoOptions,
    ...comboOptions,
    ...modelOptions,
    ...directOptions,
    ...addOptions,
  ]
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
export function selectionLabel(
  modelID: string,
  providers: GatewayProviderForAgent[],
  combos: PickerCombo[],
  autos: PickerAuto[] = [],
): string {
  const [head = "", ...rest] = modelID.split("/")
  const tail = rest.join("/")
  if (!tail) return modelID
  if (head === "cannonbolt")
    return autos.find((auto) => auto.id === modelID)?.name ?? combos.find((combo) => combo.id === tail)?.name ?? tail
  const provider = providers.find((entry) => entry.id === head)
  const model = provider?.models.find((entry) => entry.id === tail)
  return `${provider?.friendlyName ?? head} · ${model ? modelName(model) : tail.replace(/^(?:models\/)+/, "")}`
}

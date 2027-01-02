import { GATEWAY_ROUTE_NAME, KILO_AUTO, KILO_PROVIDER_ID } from "../../../src/shared/provider-model" // kilocode_change
import type { Provider, ProviderModel, ModelSelection } from "../types/messages"

export type EnrichedModel = ProviderModel & { providerID: string; providerName: string }

// kilocode_change start - CannonBolt: only models that can answer
/**
 * Whether a model of the "kilo" provider is one Gateway-Lite serves. The provider also carries a public catalog of
 * hundreds of models; on the Gateway-Lite route, asking for one of those quietly got an answer from another model.
 */
export function isServed(providers: Record<string, Provider>, providerID: string, modelID: string): boolean {
  if (providerID !== KILO_PROVIDER_ID || providers[KILO_PROVIDER_ID]?.name !== GATEWAY_ROUTE_NAME) return true
  return modelID === KILO_AUTO.modelID || !!providers.cannonbolt?.models[modelID]
}

/**
 * Models of a provider the agent is connected to by itself, such as a key in the environment: not through Gateway-Lite.
 * One known to call no tools (embeddings, speech, pictures) can't do an agent's work.
 */
export function directModels(models: EnrichedModel[], connected: string[]): EnrichedModel[] {
  return models.filter(
    (model) =>
      model.providerID !== KILO_PROVIDER_ID &&
      model.providerID !== "cannonbolt" &&
      connected.includes(model.providerID) &&
      model.capabilities?.toolcall !== false,
  )
}
// kilocode_change end

/**
 * Flatten a provider map into a list of models enriched with provider info.
 */
export function flattenModels(providers: Record<string, Provider>): EnrichedModel[] {
  const result: EnrichedModel[] = []
  for (const providerID of Object.keys(providers)) {
    const provider = providers[providerID]!
    for (const modelID of Object.keys(provider.models)) {
      result.push({
        ...provider.models[modelID]!,
        id: modelID,
        providerID,
        providerName: provider.name,
      })
    }
  }
  return result
}

/**
 * Find an enriched model from a flat model list by provider ID and model ID.
 */
export function findModel(models: EnrichedModel[], selection: ModelSelection | null): EnrichedModel | undefined {
  if (!selection) return undefined
  return models.find((m) => m.providerID === selection.providerID && m.id === selection.modelID)
}

/**
 * True when the selection points to an existing model in a connected provider.
 * Kilo gateway models remain usable whenever the provider catalog exposes them.
 */
export function isModelValid(
  providers: Record<string, Provider>,
  connected: string[],
  selection: ModelSelection | null,
): boolean {
  if (!selection) return false
  // Provider models are discovered and verified by Gateway-Lite rather than
  // Kilo's native provider catalog. The Gateway enforces opt-in and chat
  // eligibility again when the completion request is routed.
  if (selection.providerID === "cannonbolt") return /^[^/]+\/.+$/.test(selection.modelID)
  const provider = providers[selection.providerID]
  if (!provider) return false
  if (selection.providerID !== "kilo" && !connected.includes(selection.providerID)) return false
  return !!provider.models[selection.modelID] && isServed(providers, selection.providerID, selection.modelID) // kilocode_change
}

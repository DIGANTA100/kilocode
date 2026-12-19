export type AutocompleteProviderID = "kilo" | "mistral" | "cannonbolt" // kilocode_change - CannonBolt AG-015: Gateway-Lite
export type DirectAutocompleteProviderID = Exclude<AutocompleteProviderID, "kilo" | "cannonbolt"> // kilocode_change - CannonBolt AG-015

export interface AutocompleteModelDef {
  /** Stable combined value for internal comparisons. */
  readonly id: string
  /** Model value stored in settings and sent to the autocomplete API. */
  readonly modelID: string
  /** Human-readable label shown in settings. */
  readonly label: string
  /** Provider value stored in settings and used by the selector group. */
  readonly providerID: AutocompleteProviderID
  /** Provider display name for status bar / telemetry. */
  readonly provider: string
  /** Full model ID sent upstream by the autocomplete route. */
  readonly requestModel: string
  /** Provider key to use for direct BYOK. Empty means Kilo Gateway. */
  readonly directProvider?: DirectAutocompleteProviderID
  /** Request temperature. */
  readonly temperature: number
}

const models: AutocompleteModelDef[] = [
  // kilocode_change start - CannonBolt AG-015: Gateway-Lite's instant-tab combo, CannonBolt's default
  {
    id: "cannonbolt/instant-tab",
    modelID: "cannonbolt/instant-tab",
    label: "Instant tab combo",
    providerID: "cannonbolt",
    provider: "Gateway-Lite",
    requestModel: "cannonbolt/instant-tab",
    temperature: 0.2,
  },
  // kilocode_change end
  {
    id: "kilo/mistralai/codestral-2508",
    modelID: "mistralai/codestral-2508",
    label: "Codestral",
    providerID: "kilo",
    provider: "Kilo Gateway",
    requestModel: "mistralai/codestral-2508",
    temperature: 0.2,
  },
  {
    id: "mistral/codestral-2508",
    modelID: "codestral-2508",
    label: "Codestral",
    providerID: "mistral",
    provider: "Mistral",
    requestModel: "codestral-2508",
    directProvider: "mistral",
    temperature: 0.2,
  },
]

export const AUTOCOMPLETE_MODELS: readonly AutocompleteModelDef[] = models

// kilocode_change start - CannonBolt AG-015: Gateway-Lite (Kilo's hosted service needs an account CannonBolt doesn't offer)
export const DEFAULT_AUTOCOMPLETE_PROVIDER_ID: AutocompleteProviderID = "cannonbolt"
export const DEFAULT_AUTOCOMPLETE_MODEL_ID = "cannonbolt/instant-tab"
// kilocode_change end

export const DEFAULT_AUTOCOMPLETE_MODEL: AutocompleteModelDef = (() => {
  const found = models.find(
    (m) => m.providerID === DEFAULT_AUTOCOMPLETE_PROVIDER_ID && m.modelID === DEFAULT_AUTOCOMPLETE_MODEL_ID,
  )
  if (!found) {
    throw new Error(
      `DEFAULT_AUTOCOMPLETE_MODEL not found: provider=${DEFAULT_AUTOCOMPLETE_PROVIDER_ID} model=${DEFAULT_AUTOCOMPLETE_MODEL_ID}`,
    )
  }
  return found
})()

export function getAutocompleteModel(provider?: string, model?: string): AutocompleteModelDef {
  // When provider is unset, always use the default provider (CannonBolt: Gateway-Lite). Direct-provider // kilocode_change - CannonBolt AG-015
  // use must be opted into explicitly via the provider setting — never inferred
  // from a model name, since the same plain model id can exist on multiple
  // providers and we don't want to silently route legacy settings to BYOK.
  const pid = provider ?? DEFAULT_AUTOCOMPLETE_PROVIDER_ID // kilocode_change - CannonBolt AG-015
  for (const m of models) {
    if (m.providerID === pid && m.modelID === model) return m
  }
  return DEFAULT_AUTOCOMPLETE_MODEL
}

export function getAutocompleteModelById(id: string): AutocompleteModelDef {
  for (const m of models) {
    if (m.id === id) return m
  }
  return DEFAULT_AUTOCOMPLETE_MODEL
}

export function validAutocompleteProvider(value: unknown) {
  if (typeof value !== "string") return false
  return models.some((m) => m.providerID === value)
}

export function validAutocompleteModel(value: unknown) {
  if (typeof value !== "string") return false
  return models.some((m) => m.modelID === value)
}

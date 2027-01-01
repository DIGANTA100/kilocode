export interface GatewayModelForAgent {
  id: string
  name?: string
  verified?: boolean
  agentEnabled?: boolean
  visible?: boolean
  chatEligible?: boolean
  /** IQ-017: what Gateway-Lite's capability registry knows about the model; absent when nothing is. */
  known?: { context?: number; output?: number; tools?: boolean; vision?: boolean }
}

export interface GatewayProviderForAgent {
  id: string
  friendlyName: string
  /** "local" for a model runtime on this PC, which needs no account. */
  type?: string
  enabled?: boolean
  accounts: Array<{ enabled: boolean; hasKey: boolean }>
  models: GatewayModelForAgent[]
}

export interface GatewayAgentModelOption {
  providerId: string
  providerName: string
  connectedAccounts: number
  /** A model on this PC: no account serves it. */
  local?: true
  model: GatewayModelForAgent
  selection: { providerID: "cannonbolt"; modelID: string }
}

type Served = Pick<GatewayProviderForAgent, "type" | "enabled"> & { models: readonly unknown[] }

/** A switched-on runtime on this PC (Ollama, LM Studio, …) whose models are known: it has no accounts. */
export const isLocalProvider = (provider: Served) =>
  provider.type === "local" && provider.enabled !== false && provider.models.length > 0

/** Who can serve a provider's models now, or undefined when nobody can. */
function servedBy(
  provider: GatewayProviderForAgent,
): Pick<GatewayAgentModelOption, "connectedAccounts" | "local"> | undefined {
  const connectedAccounts = provider.accounts.filter((account) => account.enabled && account.hasKey).length
  if (connectedAccounts) return { connectedAccounts }
  return isLocalProvider(provider) ? { connectedAccounts: 0, local: true } : undefined
}

export function gatewayAgentModelOptions(providers: GatewayProviderForAgent[]): GatewayAgentModelOption[] {
  return providers.flatMap((provider) => {
    const served = servedBy(provider)
    if (!served) return []
    return provider.models
      .filter((model) => model.verified === true && model.agentEnabled === true && model.visible !== false && model.chatEligible === true)
      .map((model) => ({
        providerId: provider.id,
        providerName: provider.friendlyName,
        ...served,
        model,
        selection: { providerID: "cannonbolt" as const, modelID: `${provider.id}/${model.id}` },
      }))
  })
}

/**
 * Models that passed a test on a connected account but were not added to Agent yet. The model
 * picker offers them so one choice adds the model and selects it.
 */
export function gatewayAddableModelOptions(providers: GatewayProviderForAgent[]): GatewayAgentModelOption[] {
  return providers.flatMap((provider) => {
    const served = servedBy(provider)
    if (!served) return []
    return provider.models
      .filter((model) => model.verified === true && model.agentEnabled !== true && model.visible !== false && model.chatEligible === true)
      .map((model) => ({
        providerId: provider.id,
        providerName: provider.friendlyName,
        ...served,
        model,
        selection: { providerID: "cannonbolt" as const, modelID: `${provider.id}/${model.id}` },
      }))
  })
}

export function isGatewayAgentSelection(selection: { providerID: string; modelID: string } | null, modelID?: string): boolean {
  return selection?.providerID === "cannonbolt" && (!modelID || selection.modelID === modelID)
}

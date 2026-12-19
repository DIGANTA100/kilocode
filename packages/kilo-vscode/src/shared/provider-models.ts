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
  accounts: Array<{ enabled: boolean; hasKey: boolean }>
  models: GatewayModelForAgent[]
}

export interface GatewayAgentModelOption {
  providerId: string
  providerName: string
  connectedAccounts: number
  model: GatewayModelForAgent
  selection: { providerID: "cannonbolt"; modelID: string }
}

export function gatewayAgentModelOptions(providers: GatewayProviderForAgent[]): GatewayAgentModelOption[] {
  return providers.flatMap((provider) => {
    const connectedAccounts = provider.accounts.filter((account) => account.enabled && account.hasKey).length
    if (!connectedAccounts) return []
    return provider.models
      .filter((model) => model.verified === true && model.agentEnabled === true && model.visible !== false && model.chatEligible === true)
      .map((model) => ({
        providerId: provider.id,
        providerName: provider.friendlyName,
        connectedAccounts,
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
    const connectedAccounts = provider.accounts.filter((account) => account.enabled && account.hasKey).length
    if (!connectedAccounts) return []
    return provider.models
      .filter((model) => model.verified === true && model.agentEnabled !== true && model.visible !== false && model.chatEligible === true)
      .map((model) => ({
        providerId: provider.id,
        providerName: provider.friendlyName,
        connectedAccounts,
        model,
        selection: { providerID: "cannonbolt" as const, modelID: `${provider.id}/${model.id}` },
      }))
  })
}

export function isGatewayAgentSelection(selection: { providerID: string; modelID: string } | null, modelID?: string): boolean {
  return selection?.providerID === "cannonbolt" && (!modelID || selection.modelID === modelID)
}

import { describe, expect, it } from "bun:test"
import { gatewayAgentModelOptions, isGatewayAgentSelection } from "../../src/shared/provider-models"

describe("Gateway Agent model selection", () => {
  const providers = [{
    id: "google",
    friendlyName: "Google AI Studio",
    accounts: [{ enabled: true, hasKey: true }, { enabled: false, hasKey: true }],
    models: [
      { id: "models/gemini-flash", name: "Gemini Flash", verified: true, agentEnabled: true },
      { id: "models/gemini-pro", name: "Gemini Pro", verified: true, agentEnabled: false },
      { id: "models/untested", verified: false, agentEnabled: true },
    ],
  }]

  it("lists only tested, opted-in models with an enabled credential", () => {
    const options = gatewayAgentModelOptions(providers)
    expect(options.map((option) => option.model.id)).toEqual(["models/gemini-flash"])
    expect(options[0]).toMatchObject({ connectedAccounts: 1, selection: { providerID: "cannonbolt", modelID: "google/models/gemini-flash" } })
  })

  it("switches the active route between Gateway and native Kilo selections", () => {
    const providerSelection = gatewayAgentModelOptions(providers)[0]!.selection
    expect(isGatewayAgentSelection(providerSelection)).toBe(true)
    expect(isGatewayAgentSelection({ providerID: "kilo", modelID: "kilo-auto/free" })).toBe(false)
  })
})

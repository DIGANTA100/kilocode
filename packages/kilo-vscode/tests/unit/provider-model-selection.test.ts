import { describe, expect, it } from "bun:test"
import { gatewayAgentModelOptions, isGatewayAgentSelection } from "../../src/shared/provider-models"
import { isModelValid } from "../../webview-ui/src/context/provider-utils"

describe("Gateway Agent model selection", () => {
  const providers = [{
    id: "google",
    friendlyName: "Google AI Studio",
    accounts: [{ enabled: true, hasKey: true }, { enabled: false, hasKey: true }],
    models: [
      { id: "gemini-flash", name: "Gemini Flash", verified: true, agentEnabled: true, chatEligible: true },
      { id: "gemini-pro", name: "Gemini Pro", verified: true, agentEnabled: false, chatEligible: true },
      { id: "untested", verified: false, agentEnabled: true, chatEligible: true },
      { id: "gemini-flash-tts", verified: true, agentEnabled: true, chatEligible: false },
    ],
  }]

  it("lists only tested, opted-in models with an enabled credential", () => {
    const options = gatewayAgentModelOptions(providers)
    expect(options.map((option) => option.model.id)).toEqual(["gemini-flash"])
    expect(options[0]).toMatchObject({ connectedAccounts: 1, selection: { providerID: "cannonbolt", modelID: "google/gemini-flash" } })
  })

  it("switches the active route between Gateway and native Kilo selections", () => {
    const providerSelection = gatewayAgentModelOptions(providers)[0]!.selection
    expect(isGatewayAgentSelection(providerSelection)).toBe(true)
    expect(isModelValid({}, [], providerSelection)).toBe(true)
    expect(isGatewayAgentSelection({ providerID: "kilo", modelID: "kilo-auto/free" })).toBe(false)
  })
})

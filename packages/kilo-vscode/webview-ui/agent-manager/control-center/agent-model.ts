/** Loads a Gateway-Lite model or combo into the Agent's model catalog so a session can select it. */
import { friendlyGatewayError } from "./gateway-client"

type Host = {
  postMessage(message: { type: "registerProviderModel"; requestId: string; providerID: string; gatewayProviderID: string; modelID: string; name: string }): void
  onMessage(handler: (message: { type: string; [key: string]: unknown }) => void): () => void
}

/**
 * `gatewayProviderID` is the provider id for a provider model (`groq` for `groq/llama-70b`)
 * and `cannonbolt` for a combo (`cannonbolt/fast`).
 */
export function registerAgentModel(host: Host, model: { gatewayProviderID: string; modelID: string; name: string }, timeoutMs = 15_000): Promise<void> {
  return new Promise((resolve, reject) => {
    const requestId = `cc-register-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`
    const timer = setTimeout(() => {
      stop()
      reject(new Error("Loading the model into Agent took too long. Try again."))
    }, timeoutMs)
    const stop = host.onMessage((message) => {
      if (message.type !== "providerModelRegistered" || message.requestId !== requestId) return
      clearTimeout(timer)
      stop()
      if (message.ok === true) resolve()
      else reject(new Error(friendlyGatewayError(message.error ?? "The model could not be loaded into Agent.")))
    })
    host.postMessage({ type: "registerProviderModel", requestId, providerID: "cannonbolt", ...model })
  })
}

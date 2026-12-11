// kilocode_change - new file (CannonBolt IQ-009): no silent model downgrades.
//
// A step-finish part names the model that answered when it is not the one the message was sent to:
// a CannonBolt Gateway combo fell back (the gateway's X-CB-Fallback-From). The chat shows one badge
// per message, in the row where the last such step ended, naming each model that answered instead.
import type { Part, Provider } from "../types/messages"

export interface AnsweredBy {
  /** The step-finish part the badge sits with: the last one that names another model. */
  anchor: string
  providerID: string
  /** The models that answered instead, in order, without repeats. */
  models: string[]
}

export function answeredBy(
  parts: readonly Part[],
  message: { providerID?: string; modelID?: string },
): AnsweredBy | undefined {
  let found: AnsweredBy | undefined
  for (const part of parts) {
    if (part.type !== "step-finish" || !part.model?.modelID) continue
    if (part.model.providerID === message.providerID && part.model.modelID === message.modelID) continue
    const models = found?.models ?? []
    if (!models.includes(part.model.modelID)) models.push(part.model.modelID)
    found = { anchor: part.id, providerID: part.model.providerID, models }
  }
  return found
}

/** The badge goes in the row that holds its step, or in the message when it is not split into rows. */
export function showsAnsweredBy(found: AnsweredBy | undefined, rowParts?: readonly { id: string }[]): boolean {
  if (!found) return false
  return !rowParts || rowParts.some((part) => part.id === found.anchor)
}

/** A model's name as the provider lists it, or its id. */
export function modelName(providers: Record<string, Provider> | undefined, providerID: string, modelID: string) {
  return providers?.[providerID]?.models?.[modelID]?.name || modelID
}

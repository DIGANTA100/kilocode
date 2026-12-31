// kilocode_change - new file (CannonBolt IQ-020): what really answered.
//
// The line under an answer sums the steps behind it: the models that answered, their providers, the tokens and
// the time the models worked. A step Gateway-Lite answered names its model in `route`; without one the step's
// own model counts, or the one the message was sent to.
import { createSignal } from "solid-js"
import type { Message, Part, Provider, StepFinishPart } from "../types/messages"
import { formatDuration } from "./message-time"

const GATEWAY = "cannonbolt"

export interface AnswerModel {
  providerID: string
  modelID: string
}

export interface AnswerDetails {
  /** The models that answered, in order, without repeats. */
  models: AnswerModel[]
  /** Everything sent, cached tokens included. */
  input: number
  cached: number
  /** Everything received, reasoning included. */
  output: number
  /** Milliseconds the models worked, without tools and waiting. */
  elapsed: number
}

const sent = (message: Message): AnswerModel => ({
  providerID: message.providerID ?? message.model?.providerID ?? "",
  modelID: message.modelID ?? message.model?.modelID ?? "",
})

const none = { input: 0, output: 0, reasoning: 0, cache: { read: 0, write: 0 } }

function counts(step: StepFinishPart) {
  const tokens = step.tokens ?? none
  const cache = tokens.cache ?? none.cache
  return {
    input: tokens.input + cache.read + cache.write,
    cached: cache.read,
    output: tokens.output + (tokens.reasoning ?? 0),
    elapsed: Math.max(0, step.time?.elapsed ?? 0),
  }
}

/** What answered, or nothing when no step finished (stopped or failed before an answer). */
export function answerDetails(messages: readonly Message[], parts: (id: string) => Part[]): AnswerDetails | undefined {
  const total: AnswerDetails = { models: [], input: 0, cached: 0, output: 0, elapsed: 0 }
  for (const message of messages) {
    for (const step of parts(message.id).filter((part): part is StepFinishPart => part.type === "step-finish")) {
      const model = step.route ? { providerID: GATEWAY, modelID: step.route } : (step.model ?? sent(message))
      const known = total.models.some((item) => item.modelID === model.modelID && item.providerID === model.providerID)
      if (model.modelID && !known) total.models.push(model)
      const used = counts(step)
      total.input += used.input
      total.cached += used.cached
      total.output += used.output
      total.elapsed += used.elapsed
    }
  }
  return total.models.length ? total : undefined
}

// Gateway-Lite's names for its providers ("groq" is "Groq"), as the model menu last loaded them.
const [names, setNames] = createSignal<Record<string, string>>({})

export function rememberProviderNames(providers: readonly { id: string; friendlyName?: string }[]) {
  setNames(Object.fromEntries(providers.flatMap((item) => (item.friendlyName ? [[item.id, item.friendlyName]] : []))))
}

/** A model and its provider as a person knows them; an id stands in for a name that isn't known. */
export function answerNames(model: AnswerModel, providers: Record<string, Provider> | undefined) {
  const provider = providers?.[model.providerID]
  const name = provider?.models?.[model.modelID]?.name
  const slash = model.modelID.indexOf("/")
  const prefix = slash > 0 ? model.modelID.slice(0, slash) : ""
  // Behind Gateway-Lite the provider is the first part of the id; its own combos have none.
  if (model.providerID === GATEWAY && prefix && prefix !== GATEWAY) {
    return { model: name || model.modelID.slice(slash + 1), provider: names()[prefix] ?? prefix }
  }
  return { model: name || model.modelID, provider: provider?.name || model.providerID }
}

/** The models of one provider stand together: "Small, Big · Groq"; other providers follow: "Flash · Gemini". */
export function answerLabel(models: readonly AnswerModel[], providers: Record<string, Provider> | undefined) {
  const groups = new Map<string, string[]>()
  for (const model of models) {
    const named = answerNames(model, providers)
    groups.set(named.provider, [...(groups.get(named.provider) ?? []), named.model])
  }
  return [...groups].map(([provider, list]) => (provider ? `${list.join(", ")} · ${provider}` : list.join(", ")))
}

/** "0.8s" and "3.4s" for a quick answer, then whole seconds and minutes. */
export function formatElapsed(ms: number, locale: string) {
  if (ms >= 9_950) return formatDuration(ms)
  const seconds = Math.max(0.1, ms / 1000)
  const digits = { minimumFractionDigits: 1, maximumFractionDigits: 1 }
  return `${new Intl.NumberFormat(locale, digits).format(seconds)}s`
}

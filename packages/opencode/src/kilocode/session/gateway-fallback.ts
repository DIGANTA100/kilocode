// kilocode_change - new file (CannonBolt IQ-009): no silent model downgrades.
//
// When a CannonBolt Gateway combo falls back to another model, the gateway names the model it
// meant to use in X-CB-Fallback-From and the model that answered in X-CB-Route. The step records
// the model that answered (the step-finish part's `model`), so the chat can show it next to the
// one the user picked. Answers without the header record nothing.
import type { ProviderMetadata } from "@opencode-ai/llm"
import { ProviderV2 } from "@opencode-ai/core/provider"
import { ModelV2 } from "@opencode-ai/core/model"
import { isRecord } from "@/util/record"

export namespace CannonBoltFallback {
  const ns = "cannonbolt"
  export const FALLBACK_HEADER = "x-cb-fallback-from"
  export const ROUTE_HEADER = "x-cb-route"

  /** A gateway model id (provider/model): printable, no spaces, as the gateway writes its headers. */
  function id(value: unknown) {
    if (typeof value !== "string") return
    const text = value.trim()
    if (!/^[\x21-\x7E]{1,128}$/.test(text)) return
    return text
  }

  function header(headers: Record<string, string> | undefined, name: string) {
    return Object.entries(headers ?? {}).find(([key]) => key.toLowerCase() === name)?.[1]
  }

  export function write(metadata: ProviderMetadata | undefined, headers: Record<string, string> | undefined) {
    const fallbackFrom = id(header(headers, FALLBACK_HEADER))
    const route = id(header(headers, ROUTE_HEADER))
    if (!fallbackFrom || !route) return metadata
    const current = isRecord(metadata?.[ns]) ? metadata[ns] : {}
    return { ...metadata, [ns]: { ...current, route, fallbackFrom } } satisfies ProviderMetadata
  }

  /** The model that answered a fallen-back step, under the gateway provider the step used. */
  export function read(metadata: ProviderMetadata | undefined, providerID: ProviderV2.ID) {
    const current = metadata?.[ns]
    if (!isRecord(current)) return
    const route = id(current.route)
    if (!route || !id(current.fallbackFrom)) return
    return { providerID, modelID: ModelV2.ID.make(route) }
  }
}

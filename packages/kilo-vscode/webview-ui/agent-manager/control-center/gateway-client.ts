/**
 * Promise-based access to the Gateway-Lite admin API from the Agent Manager webview.
 *
 * Requests travel as `gateway.request` messages to the extension host, which forwards
 * them to the CannonBolt core bridge; the answer comes back as a `gateway.result` with
 * the same id. Failures reach callers as one friendly sentence, never a raw response.
 */

export type GatewayAction =
  | "providers.list"
  | "combos.list"
  | "combos.save"
  | "combos.patch"
  | "combos.remove"
  | "combos.reorder"
  | "combos.preview"
  | "combos.test"
  | "combos.stats"
  | "usage.summary"
  | "usage.health" // kilocode_change (CannonBolt GW-035)
  | "usage.requests"
  | "usage.task"
  | "usage.reset"
  | "privacy.get"
  | "privacy.set"
  | "strict.get"
  | "strict.set"
  | "settings.export" // kilocode_change (CannonBolt GW-038)
  | "settings.import" // kilocode_change (CannonBolt GW-038)
  // kilocode_change start (CannonBolt GW-026)
  | "budget.get"
  | "budget.set"
  // kilocode_change end

export interface GatewayRequestMessage {
  type: "gateway.request"
  id: string
  action: GatewayAction
  comboId?: string
  providerId?: string
  payload?: Record<string, unknown>
}

export interface GatewayTransport {
  postMessage(message: GatewayRequestMessage): void
  onMessage(handler: (message: { type: string; [key: string]: unknown }) => void): () => void
}

export interface GatewayRequestOptions {
  comboId?: string
  providerId?: string
  payload?: Record<string, unknown>
  /** Give up after this long; the bridge itself gives up after at most two minutes. */
  timeoutMs?: number
}

export interface GatewayClient {
  request<T>(action: GatewayAction, options?: GatewayRequestOptions): Promise<T>
  /** Stops listening. Requests still in flight never settle, so nothing updates after unmount. */
  dispose(): void
}

export class GatewayError extends Error {
  override name = "GatewayError"
}

const DEFAULT_TIMEOUT_MS = 130_000

/** One plain sentence for a failed admin request. */
export function friendlyGatewayError(raw: unknown): string {
  const text = (typeof raw === "string" ? raw : raw instanceof Error ? raw.message : "").replace(/^(?:\w*Error:\s*)+/, "").trim()
  if (!text) return "Gateway-Lite did not answer. Try again in a moment."
  if (/ECONNREFUSED|ECONNRESET|fetch failed|socket hang up|not running|not reachable/i.test(text)) {
    return "Gateway-Lite is not running yet. It starts with CannonBolt; try again in a moment."
  }
  if (/timed? ?out|TimeoutError|aborted/i.test(text)) return "Gateway-Lite took too long to answer. Try again."
  if (/command .*cannonbolt\.providers\.request.* not found/i.test(text)) {
    return "The CannonBolt core extension is not running, so Gateway-Lite cannot be reached."
  }
  if (/unsupported gateway-lite action/i.test(text)) return "This build of CannonBolt cannot do that yet. Restart CannonBolt and try again."
  const status = /(?:^HTTP |\()(\d{3})\)?$/.exec(text)?.[1]
  if (status) {
    if (status === "401" || status === "403") return "Gateway-Lite refused the request. Restart CannonBolt to refresh its sign-in."
    if (status === "404") return "Gateway-Lite could not find that item. It may have been removed."
    return "Gateway-Lite could not complete that request."
  }
  if (/^[[{<]/.test(text)) return "Gateway-Lite returned an unexpected answer."
  const sentence = text.length > 220 ? `${text.slice(0, 217).trimEnd()}…` : text
  return /[.!?…]$/.test(sentence) ? sentence : `${sentence}.`
}

export function createGatewayClient(transport: GatewayTransport, prefix = "cc"): GatewayClient {
  const pending = new Map<string, { resolve: (value: unknown) => void; reject: (error: Error) => void; timer: ReturnType<typeof setTimeout> }>()
  let counter = 0
  const unsubscribe = transport.onMessage((message) => {
    if (message.type !== "gateway.result" || typeof message.id !== "string") return
    const entry = pending.get(message.id)
    if (!entry) return
    pending.delete(message.id)
    clearTimeout(entry.timer)
    if (message.ok === true) entry.resolve(message.data)
    else entry.reject(new GatewayError(friendlyGatewayError(message.error)))
  })
  return {
    request<T>(action: GatewayAction, options: GatewayRequestOptions = {}) {
      return new Promise<T>((resolve, reject) => {
        const id = `${prefix}-${Date.now().toString(36)}-${(++counter).toString(36)}`
        const timer = setTimeout(() => {
          if (!pending.delete(id)) return
          reject(new GatewayError(friendlyGatewayError("timed out")))
        }, options.timeoutMs ?? DEFAULT_TIMEOUT_MS)
        pending.set(id, { resolve: resolve as (value: unknown) => void, reject, timer })
        const message: GatewayRequestMessage = { type: "gateway.request", id, action }
        if (options.comboId !== undefined) message.comboId = options.comboId
        if (options.providerId !== undefined) message.providerId = options.providerId
        if (options.payload !== undefined) message.payload = options.payload
        transport.postMessage(message)
      })
    },
    dispose() {
      unsubscribe()
      for (const entry of pending.values()) clearTimeout(entry.timer)
      pending.clear()
    },
  }
}

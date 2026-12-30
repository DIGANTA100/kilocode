// kilocode_change - new file (CannonBolt AG-017): the headers the agent sends CannonBolt's own gateway

/** The provider id the agent extension gives the local Gateway-Lite (kilo-vscode `GATEWAY_PROVIDER_ID`). */
export const CANNONBOLT_GATEWAY_PROVIDER = "cannonbolt"

/** AG-015: Gateway-Lite's address when the agent's config gives none (kilo-vscode `CANNONBOLT_GATEWAY_BASE_URL`). */
export const CANNONBOLT_GATEWAY_DEFAULT_BASE_URL = "http://127.0.0.1:20128/v1"

/** AG-015: the agent's key for Gateway-Lite in the engine's environment (kilo-vscode `GATEWAY_KEY_ENV`). */
export const CANNONBOLT_GATEWAY_KEY_ENV = "CANNONBOLT_GATEWAY_KEY"

/**
 * AG-015: where autocomplete's fill-in-the-middle requests go: Gateway-Lite's /v1/fim/completions at
 * the `cannonbolt` provider's configured address, with its configured key or else the engine's
 * CANNONBOLT_GATEWAY_KEY. A `{env:...}` reference the config left unresolved is not a key.
 */
export function cannonboltFimEndpoint(
  options: unknown,
  env: Record<string, string | undefined>,
): { url: string; token?: string } {
  const opts = options && typeof options === "object" ? (options as Record<string, unknown>) : {}
  const base =
    typeof opts.baseURL === "string" && opts.baseURL.trim() ? opts.baseURL.trim() : CANNONBOLT_GATEWAY_DEFAULT_BASE_URL
  const configured =
    typeof opts.apiKey === "string" && opts.apiKey && !opts.apiKey.startsWith("{env:") ? opts.apiKey : undefined
  const token = configured ?? (env[CANNONBOLT_GATEWAY_KEY_ENV] || undefined)
  return { url: `${base.replace(/\/+$/, "")}/fim/completions`, ...(token ? { token } : {}) }
}

/** Gateway-Lite keys its per-task usage totals (AG-017) and its task routes (GW-019) on this header. */
export const CANNONBOLT_TASK_HEADER = "X-CB-Task"

const LOOPBACK = new Set(["127.0.0.1", "localhost", "[::1]", "::1"])

function onThisMachine(baseURL: unknown): boolean {
  if (typeof baseURL !== "string") return false
  try {
    return LOOPBACK.has(new URL(baseURL).hostname.toLowerCase())
  } catch {
    return false
  }
}

/**
 * Whether requests go to Gateway-Lite: the "cannonbolt" provider, or the "kilo" provider when the
 * extension points it at Gateway-Lite on this machine (its route when no Kilo account is signed in).
 */
export function isCannonboltGateway(providerID: string, baseURL: unknown): boolean {
  if (providerID === CANNONBOLT_GATEWAY_PROVIDER) return true
  return providerID === "kilo" && onThisMachine(baseURL)
}

/**
 * IQ-018: whether a provider goes to Gateway-Lite while its strict mode is on ("only the model I
 * pick"). The extension writes the switch into the provider's options as `strict`.
 */
export function isStrictGateway(providerID: string, options: Record<string, unknown> | undefined): boolean {
  return options?.strict === true && isCannonboltGateway(providerID, options.baseURL)
}

/**
 * IQ-018: whether a `small_model` setting names one exact model. Gateway-Lite's combos and auto
 * models can go to several, and strict mode refuses them.
 */
export function isExactModel(model: string): boolean {
  const [provider, ...rest] = model.split("/")
  const id = rest.join("/")
  if (!id) return false
  if (provider === CANNONBOLT_GATEWAY_PROVIDER) return !id.startsWith(`${CANNONBOLT_GATEWAY_PROVIDER}/`)
  return provider !== "kilo" || !/^(?:auto-max$|kilo-auto\/|cannonbolt\/)/.test(id)
}

/** The title request runs as `KiloSessionPrompt.titleID(session)`; it is part of that session's work. */
const TITLE_PREFIX = "title-"

/** The task a request belongs to: its session, also for the session's title request. */
export function cannonboltTask(sessionID: string): string {
  return sessionID.startsWith(TITLE_PREFIX) && sessionID.length > TITLE_PREFIX.length
    ? sessionID.slice(TITLE_PREFIX.length)
    : sessionID
}

/** `X-CB-Task: <session id>` for Gateway-Lite; nothing for any other provider. */
export function cannonboltGatewayHeaders(
  providerID: string,
  baseURL: unknown,
  sessionID: string,
): Record<string, string> {
  return isCannonboltGateway(providerID, baseURL) ? { [CANNONBOLT_TASK_HEADER]: cannonboltTask(sessionID) } : {}
}

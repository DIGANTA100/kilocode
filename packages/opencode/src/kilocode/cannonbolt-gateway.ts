// kilocode_change - new file (CannonBolt AG-017): the headers the agent sends CannonBolt's own gateway

/** The provider id the agent extension gives the local Gateway-Lite (kilo-vscode `GATEWAY_PROVIDER_ID`). */
export const CANNONBOLT_GATEWAY_PROVIDER = "cannonbolt"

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

// kilocode_change - new file (CannonBolt SC-003): the agent's key for Gateway-Lite's /v1.
//
// Gateway-Lite only serves /v1 to callers with a key. CannonBolt's core extension holds the agent's
// key and hands it over through an internal command. The CLI gets it as an environment variable,
// and the provider config refers to it as {env:...}, so the key itself is never written to disk.

/** The internal command of the CannonBolt core extension that returns the agent's key. */
export const GATEWAY_KEY_COMMAND = "cannonbolt.gateway.agentKey"
/** The environment variable the CLI reads the key from. */
export const GATEWAY_KEY_ENV = "CANNONBOLT_GATEWAY_KEY"
/** What the provider config stores instead of the key. */
export const GATEWAY_KEY_REF = `{env:${GATEWAY_KEY_ENV}}`

type CommandRunner = (command: string) => PromiseLike<unknown>

/**
 * Asks the core extension for the agent's key. Gives "" when it is missing or slow, so the agent
 * still starts; Gateway-Lite then answers 401 and the Providers panel says so.
 */
export async function fetchGatewayKey(run: CommandRunner, timeoutMs = 15_000): Promise<string> {
  let timer: ReturnType<typeof setTimeout> | undefined
  const timeout = new Promise<undefined>((resolve) => {
    timer = setTimeout(() => resolve(undefined), timeoutMs)
  })
  try {
    const key = await Promise.race([Promise.resolve(run(GATEWAY_KEY_COMMAND)).catch(() => undefined), timeout])
    return typeof key === "string" && /^[0-9a-f]{64}$/.test(key) ? key : ""
  } finally {
    clearTimeout(timer)
  }
}

/** Headers for the agent's own requests to Gateway-Lite (the model list). */
export function gatewayAuthHeaders(key: string): Record<string, string> {
  return key ? { authorization: `Bearer ${key}` } : {}
}

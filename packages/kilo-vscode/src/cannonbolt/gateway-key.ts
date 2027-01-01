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

/** The core extension, which holds the key. Without it there is nobody to ask again. */
export const CORE_EXTENSION_ID = "cannonbolt.cannonbolt-core"

const isKey = (value: unknown): value is string => typeof value === "string" && /^[0-9a-f]{64}$/.test(value)

/**
 * Asks the core extension for the agent's key. Gives "" when it is missing or slow, so the agent
 * still starts; Gateway-Lite then answers 401 and the Providers panel says so.
 *
 * With `askEveryMs` it asks again until the time is up. A call made before the core extension has
 * registered the command is held by the editor until that extension has wholly started, which takes
 * longer than a call made a moment later; the first key from any of them counts.
 */
export async function fetchGatewayKey(run: CommandRunner, timeoutMs = 15_000, askEveryMs?: number): Promise<string> {
  const timers: Array<ReturnType<typeof setTimeout>> = []
  try {
    return await new Promise<string>((resolve) => {
      const ask = async () => {
        const answer = await Promise.resolve(run(GATEWAY_KEY_COMMAND)).catch(() => undefined)
        if (isKey(answer)) return resolve(answer)
        if (askEveryMs === undefined) resolve("")
      }
      timers.push(setTimeout(() => resolve(""), timeoutMs))
      if (askEveryMs !== undefined) timers.push(setInterval(() => void ask(), askEveryMs))
      void ask()
    })
  } finally {
    timers.forEach((timer) => clearTimeout(timer))
  }
}

/** Headers for the agent's own requests to Gateway-Lite (the model list). */
export function gatewayAuthHeaders(key: string): Record<string, string> {
  return key ? { authorization: `Bearer ${key}` } : {}
}

// kilocode_change - new file (CannonBolt AG-025): requests only a person may approve

/** The flag `Permission.ask` puts on a request that carries a dangerous command. */
export const ALWAYS_ASK_KEY = "alwaysAsk" as const

/**
 * True for a request that no rule, saved approval, "Always allow" or auto-approve may answer: a skill's
 * commands, a command outside the sandbox, and a dangerous command. Clients that approve on their own
 * must leave it to the person, or reject it when nobody is there.
 */
export function needsPerson(metadata: Readonly<Record<string, unknown>> | undefined) {
  return (
    metadata?.["skillShell"] === true || metadata?.["sandboxEscalation"] === true || metadata?.[ALWAYS_ASK_KEY] === true
  )
}

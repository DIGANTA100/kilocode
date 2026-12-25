// kilocode_change - new file (CannonBolt AG-028): takes the secrets out of a text before it is written to a
// file that people share. Gateway-Lite finds them, with the same rules that mask them in prompts (SC-009).
import { PROVIDERS_REQUEST_COMMAND, type GatewayHost } from "./gateway-provider"

export type RemovedSecret = { kind: string; count: number }

type Answer = { ok: boolean; data?: { text?: unknown; removed?: RemovedSecret[] }; error?: string }

/** The text without its secrets. Fails when Gateway-Lite can't look: the caller must not use the text as it is. */
export async function redactSecrets(run: GatewayHost["runCommand"], text: string) {
  const answer = await Promise.resolve(
    run<Answer | undefined>(PROVIDERS_REQUEST_COMMAND, {
      type: "gateway.request",
      id: "privacy.redact",
      action: "privacy.redact",
      payload: { text },
    }),
  ).catch((error: unknown): Answer => ({ ok: false, error: error instanceof Error ? error.message : String(error) }))
  if (!answer?.ok || typeof answer.data?.text !== "string") {
    const reason = answer?.error ? ` (${answer.error})` : ""
    throw new Error(
      `The session was not exported: Gateway-Lite could not check it for keys and passwords${reason}. Start Gateway-Lite and export again.`,
    )
  }
  return { text: answer.data.text, removed: answer.data.removed ?? [] }
}

/** "3 secrets were removed: 2 GitHub token, 1 password." Empty when there were none. */
export function removedNote(removed: RemovedSecret[]) {
  const total = removed.reduce((sum, entry) => sum + entry.count, 0)
  if (!total) return ""
  const kinds = removed.map((entry) => `${entry.count} ${entry.kind}`).join(", ")
  return `${total} ${total === 1 ? "secret was" : "secrets were"} removed: ${kinds}.`
}

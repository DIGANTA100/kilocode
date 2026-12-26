// kilocode_change - new file (CannonBolt AG-014): the consent screen's types, apart so the webview can use them alone.

/**
 * - `here`: stays on this computer.
 * - `server`: goes to a server on this computer that may pass it on (an OpenAI-compatible one, such as a gateway).
 * - `away`: leaves this computer.
 */
export type IndexingReach = "here" | "server" | "away"

export type IndexingDestination = {
  name: string
  reach: IndexingReach
  /** Host and port, or the folder of a local store. Never holds a key. */
  place: string
  model?: string
}

export type IndexingDestinations = {
  embeddings: IndexingDestination
  store: IndexingDestination
  /** The addresses the user has to agree to before any code is sent there. Empty when all stays here. */
  agree: string[]
}

// kilocode_change - new file (CannonBolt AG-028): History's search, in what was said in past sessions.
import type { KiloClient, Session } from "@kilocode/sdk/v2/client"

type Input = {
  client: KiloClient | null
  message: { requestId: string; query: string }
  /** The folders whose sessions History lists: the workspace first, then its worktrees. */
  dirs: string[]
  signal?: AbortSignal
  /** The session in the form the webview keeps. */
  session: (session: Session) => unknown
  post: (message: unknown) => void
}

/** Finds the sessions, makes sure the webview knows each one, and posts where the words were said. */
export async function handleSessionContentSearch(input: Input): Promise<void> {
  const done = (results: Array<{ id: string; text: string }>) =>
    input.post({ type: "sessionContentSearchResult", requestId: input.message.requestId, results })
  if (!input.client) return done([])
  try {
    const { data } = await input.client.sessionSearch.search(
      { directory: input.dirs[0], query: input.message.query, directories: input.dirs },
      { throwOnError: true, signal: input.signal },
    )
    if (input.signal?.aborted) return
    // History loads page by page, so a session found here may not be in the list yet.
    for (const item of data.results) input.post({ type: "sessionUpdated", session: input.session(item.session) })
    done(data.results.map((item) => ({ id: item.session.id, text: item.matches[0]?.text ?? "" })))
  } catch (error) {
    if (input.signal?.aborted) return
    console.error("[Kilo New] Session content search failed:", error)
    done([])
  }
}

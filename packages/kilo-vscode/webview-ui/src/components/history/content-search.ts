// kilocode_change - new file (CannonBolt AG-028): searches what was said in past sessions while the user types.
import { createSignal, onCleanup } from "solid-js"
import type { ExtensionMessage, WebviewMessage } from "../../types/messages"

/** Typing stops this long before a search goes out. */
export const SEARCH_DELAY_MS = 250
const MIN_LENGTH = 2

type Port = {
  postMessage: (message: WebviewMessage) => void
  onMessage: (handler: (message: ExtensionMessage) => void) => () => void
}

let counter = 0

/** `found` maps a session id to the line that has the words. It keeps the last answer until the next one comes. */
export function createContentSearch(port: Port) {
  const [state, setState] = createSignal<{ query: string; found: ReadonlyMap<string, string> }>({
    query: "",
    found: new Map(),
  })
  let timer: ReturnType<typeof setTimeout> | undefined
  let latest = { id: "", query: "" }

  const search = (value: string) => {
    const query = value.trim()
    if (query === latest.query) return
    clearTimeout(timer)
    latest = { id: `session-content-${++counter}`, query }
    if (query.length < MIN_LENGTH) {
      setState({ query: "", found: new Map() })
      return
    }
    const requestId = latest.id
    timer = setTimeout(
      () => port.postMessage({ type: "requestSessionContentSearch", requestId, query }),
      SEARCH_DELAY_MS,
    )
  }

  onCleanup(
    port.onMessage((message) => {
      if (message.type !== "sessionContentSearchResult" || message.requestId !== latest.id) return
      setState({ query: latest.query, found: new Map(message.results.map((item) => [item.id, item.text])) })
    }),
  )
  onCleanup(() => clearTimeout(timer))

  return { search, query: () => state().query, found: () => state().found }
}

/** The line cut where the searched words are, so that they can be marked. */
export function markWords(text: string, query: string): Array<{ text: string; hit: boolean }> {
  const line = text.replace(/\s+/g, " ").trim()
  const words = query
    .split(/\s+/)
    .filter(Boolean)
    .sort((a, b) => b.length - a.length)
    .map((word) => word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"))
  if (!line || words.length === 0) return line ? [{ text: line, hit: false }] : []
  return line
    .split(new RegExp(`(${words.join("|")})`, "gi"))
    .map((part, index) => ({ text: part, hit: index % 2 === 1 }))
    .filter((part) => part.text)
}

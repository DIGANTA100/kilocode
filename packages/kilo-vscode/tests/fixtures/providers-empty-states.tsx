// kilocode_change - new file (CannonBolt UX-010): the provider manager's grid says why it is empty
import assert from "node:assert/strict"
import { Window } from "happy-dom"

const window = new Window({ url: "https://kilo.test" })
Object.defineProperty(window, "origin", { value: window.location.origin })
Object.assign(globalThis, {
  window,
  document: window.document,
  navigator: window.navigator,
  HTMLElement: window.HTMLElement,
  HTMLInputElement: window.HTMLInputElement,
  HTMLButtonElement: window.HTMLButtonElement,
  Element: window.Element,
  SVGElement: window.SVGElement,
  Node: window.Node,
  Event: window.Event,
  InputEvent: window.InputEvent,
  KeyboardEvent: window.KeyboardEvent,
  MouseEvent: window.MouseEvent,
  MessageEvent: window.MessageEvent,
  MutationObserver: window.MutationObserver,
  ResizeObserver: window.ResizeObserver,
  requestAnimationFrame: window.requestAnimationFrame.bind(window),
  cancelAnimationFrame: window.cancelAnimationFrame.bind(window),
  getComputedStyle: window.getComputedStyle.bind(window),
})

type Request = { type: string; id: string; action: string }
const requests: Request[] = []
Object.defineProperty(globalThis, "acquireVsCodeApi", {
  value: () => ({
    postMessage: (message: Request) => {
      if (message.type === "gateway.request") requests.push(message)
    },
    getState: () => undefined,
    setState: () => {},
  }),
})

const { render } = await import("solid-js/web")
const { post } = await import("../../webview-ui/src/utils/webview-message")
const { VSCodeProvider } = await import("../../webview-ui/src/context/vscode")
const { ProvidersModal } = await import("../../webview-ui/agent-manager/ProvidersModal")

const tick = () => new Promise((resolve) => setTimeout(resolve, 0))
const lastList = () => {
  const request = requests.filter((item) => item.action === "providers.list").at(-1)
  assert(request, "the grid asks Gateway-Lite for the providers")
  return request
}
const answer = (request: Request, result: { ok: boolean; data?: unknown; error?: string }) =>
  post({ type: "gateway.result", id: request.id, ...result })
const text = () => root.textContent ?? ""
const button = (label: string) => {
  const found = [...root.querySelectorAll("button")].find((item) => item.textContent?.trim() === label)
  assert(found, `a "${label}" button is shown`)
  return found as unknown as HTMLButtonElement
}
const provider = (id: string, friendlyName: string) => ({ id, friendlyName, enabled: true, accounts: [], models: [] })

const root = document.createElement("div")
document.body.append(root)
const dispose = render(
  () => (
    <VSCodeProvider>
      <ProvidersModal embedded onClose={() => {}} />
    </VSCodeProvider>
  ),
  root,
)
try {
  await tick()

  // 1. Before the first answer: loading.
  const first = lastList()
  assert.match(text(), /Loading providers/)

  // 2. Gateway-Lite isn't running: the grid says so in a plain sentence, with a way to try again.
  answer(first, { ok: false, error: "TypeError: fetch failed" })
  await tick()
  assert.doesNotMatch(text(), /Loading providers/, "a failed load no longer looks like loading")
  assert.match(text(), /Providers couldn't be loaded/)
  assert.match(text(), /Gateway-Lite is not running yet/)
  assert.doesNotMatch(text(), /fetch failed/, "the raw error isn't shown")
  assert(root.querySelector('svg[data-art="error"]'), "the error state has its drawing")
  assert(root.querySelector('[role="alert"]'), "the error is announced")

  // 3. Try again asks again; the list arrives with no account connected yet.
  const before = requests.length
  button("Try again").click()
  await tick()
  assert(requests.length > before, "Try again asks Gateway-Lite again")
  answer(lastList(), { ok: true, data: [provider("gemini", "Google AI Studio"), provider("groq", "Groq")] })
  await tick()
  assert.doesNotMatch(text(), /Providers couldn't be loaded/)
  assert.match(text(), /Google AI Studio/)
  assert.match(text(), /No account yet: pick a provider below to connect your first one/)

  // 4. A search that matches nothing says so and offers to clear it.
  const search = root.querySelector('input[aria-label="Search providers"]') as unknown as HTMLInputElement
  assert(search)
  search.value = "zzz"
  search.dispatchEvent(new window.Event("input", { bubbles: true }) as unknown as Event)
  await tick()
  assert.match(text(), /No provider matches “zzz”/)
  assert(root.querySelector('svg[data-art="search"]'))
  button("Clear search").click()
  await tick()
  assert.match(text(), /Groq/)
  assert.doesNotMatch(text(), /No provider matches/)

  // 5. A later refresh that fails keeps the list on screen.
  button("↻ Refresh").click()
  await tick()
  answer(lastList(), { ok: false, error: "timed out" })
  await tick()
  assert.match(text(), /Groq/, "the list stays")
  assert.doesNotMatch(text(), /Providers couldn't be loaded/)

  console.log("providers empty states ok")
} finally {
  dispose()
  await window.happyDOM.close()
}

/** @jsxImportSource solid-js */
// kilocode_change - new file (CannonBolt AG-028): History's search, rendered.
import assert from "node:assert/strict"
import { Window } from "happy-dom"
import type { SessionInfo, WebviewMessage } from "../../webview-ui/src/types/messages"

const posted: WebviewMessage[] = []
const window = new Window({ url: "https://kilo.test" })
Object.defineProperty(window, "origin", { value: window.location.origin })
Object.assign(globalThis, {
  window,
  document: window.document,
  navigator: window.navigator,
  Node: window.Node,
  Element: window.Element,
  HTMLElement: window.HTMLElement,
  HTMLButtonElement: window.HTMLButtonElement,
  HTMLInputElement: window.HTMLInputElement,
  HTMLTextAreaElement: window.HTMLTextAreaElement,
  HTMLHeadElement: window.HTMLHeadElement,
  SVGElement: window.SVGElement,
  CustomEvent: window.CustomEvent,
  MouseEvent: window.MouseEvent,
  PointerEvent: window.PointerEvent,
  KeyboardEvent: window.KeyboardEvent,
  MessageEvent: window.MessageEvent,
  Event: window.Event,
  MutationObserver: window.MutationObserver,
  ResizeObserver: window.ResizeObserver,
  IntersectionObserver: window.IntersectionObserver,
  requestAnimationFrame: window.requestAnimationFrame.bind(window),
  cancelAnimationFrame: window.cancelAnimationFrame.bind(window),
  getComputedStyle: window.getComputedStyle.bind(window),
  acquireVsCodeApi: () => ({
    postMessage: (message: WebviewMessage) => posted.push(message),
    getState: () => undefined,
    setState: () => {},
  }),
})

const { post } = await import("../../webview-ui/src/utils/webview-message")
const { createSignal } = await import("solid-js")
const { render } = await import("solid-js/web")
const { DialogProvider } = await import("@kilocode/kilo-ui/context/dialog")
const { LanguageContext } = await import("../../webview-ui/src/context/language")
const { SessionContext } = await import("../../webview-ui/src/context/session")
const { VSCodeProvider } = await import("../../webview-ui/src/context/vscode")
const { default: SessionList } = await import("../../webview-ui/src/components/history/SessionList")

const now = new Date().toISOString()
const info = (id: string, title: string): SessionInfo => ({ id, title, parentID: null, createdAt: now, updatedAt: now })
const [sessions, setSessions] = createSignal([info("a", "Login page"), info("b", "Flux notes"), info("c", "Unrelated")])
const store = { sessions, currentSessionID: () => undefined, loadSessions: () => {}, sessionsHasMore: () => false }
const picked: string[] = []

const settle = (ms = 30) => new Promise((resolve) => setTimeout(resolve, ms))
const show = (ids?: () => ReadonlySet<string>) => {
  const root = document.createElement("div")
  document.body.append(root)
  const dispose = render(
    () => (
      <VSCodeProvider>
        <DialogProvider>
          <LanguageContext.Provider value={{ t: (key: string) => key } as never}>
            <SessionContext.Provider value={store as never}>
              <SessionList onSelectSession={(id) => picked.push(id)} sessionIds={ids} />
            </SessionContext.Provider>
          </LanguageContext.Provider>
        </DialogProvider>
      </VSCodeProvider>
    ),
    root,
  )
  const titles = () => [...root.querySelectorAll('[data-slot="list-item-title"]')].map((node) => node.textContent)
  const match = () => root.querySelector('[data-slot="session-row-match"]')
  const type = async (value: string) => {
    const field = '[data-slot="list-search"] input, [data-slot="list-search"] textarea'
    const input = root.querySelector<HTMLInputElement>(field)!
    input.value = value
    input.dispatchEvent(new Event("input", { bubbles: true }))
    await settle(350)
  }
  return { root, titles, match, type, dispose }
}
const searches = () => posted.filter((message) => message.type === "requestSessionContentSearch")
const answer = async (requestId: string, results: Array<{ id: string; text: string }>) => {
  post({ type: "sessionContentSearchResult", requestId, results })
  await settle()
}

{
  const view = show()
  await settle()
  assert.deepEqual(view.titles(), ["Login page", "Flux notes", "Unrelated"])

  // One letter is too little to search every conversation for.
  await view.type("f")
  assert.equal(searches().length, 0)

  await view.type("flux")
  assert.deepEqual(view.titles(), ["Flux notes"], "titles are searched at once")
  assert.equal(searches().length, 1)
  assert.equal(searches()[0]!.query, "flux")

  // An answer to an older search changes nothing.
  await answer("session-content-0", [{ id: "c", text: "stale" }])
  assert.deepEqual(view.titles(), ["Flux notes"])

  // A session that was not loaded yet arrives first, then the answer names it.
  setSessions([...sessions(), info("d", "Older one")])
  await answer(searches()[0]!.requestId, [
    { id: "a", text: "Please fix the\n  FLUX capacitor" },
    { id: "d", text: "flux again" },
  ])
  assert.deepEqual(view.titles().sort(), ["Flux notes", "Login page", "Older one"])
  assert.equal(view.match()?.textContent, "Please fix the FLUX capacitor")
  assert.equal(view.match()?.querySelector("mark")?.textContent, "FLUX")
  const rows = [...view.root.querySelectorAll<HTMLElement>('[data-slot="list-item"]')]
  rows.find((node) => node.textContent?.includes("Login page"))!.click()
  assert.deepEqual(picked, ["a"])

  await view.type("")
  assert.equal(view.titles().length, 4)
  assert.equal(view.match(), null)
  view.dispose()
}

// A list of some sessions only (a project, or the worktree tab) shows no others, also when they match.
{
  const view = show(() => new Set(["a", "b"]))
  await settle()
  await view.type("capacitor")
  assert.deepEqual(view.titles(), [])
  await answer(searches().at(-1)!.requestId, [
    { id: "a", text: "the capacitor" },
    { id: "c", text: "a capacitor" },
  ])
  assert.deepEqual(view.titles(), ["Login page"])
  view.dispose()
}

process.exit(0)

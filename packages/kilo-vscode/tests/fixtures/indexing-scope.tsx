// kilocode_change - new file (CannonBolt): every switch in Settings > Indexing acts, and Global or Local says where a change goes
import assert from "node:assert/strict"
import { Window } from "happy-dom"

const sent: Array<Record<string, unknown>> = []
const window = new Window({ url: "http://localhost" })
Object.defineProperty(window, "origin", { value: window.location.origin })
const api = {
  postMessage: (message: Record<string, unknown>) => {
    sent.push(message)
  },
  getState: () => undefined,
  setState: () => {},
}

Object.assign(globalThis, {
  window,
  document: window.document,
  navigator: window.navigator,
  localStorage: window.localStorage,
  Node: window.Node,
  Element: window.Element,
  HTMLElement: window.HTMLElement,
  HTMLDivElement: window.HTMLDivElement,
  HTMLInputElement: window.HTMLInputElement,
  HTMLTextAreaElement: window.HTMLTextAreaElement,
  HTMLButtonElement: window.HTMLButtonElement,
  SVGElement: window.SVGElement,
  ShadowRoot: window.ShadowRoot,
  customElements: window.customElements,
  CSSStyleSheet: window.CSSStyleSheet,
  MutationObserver: window.MutationObserver,
  IntersectionObserver: window.IntersectionObserver,
  ResizeObserver: window.ResizeObserver,
  CustomEvent: window.CustomEvent,
  Event: window.Event,
  MouseEvent: window.MouseEvent,
  MessageEvent: window.MessageEvent,
  PointerEvent: window.PointerEvent,
  getComputedStyle: window.getComputedStyle.bind(window),
  requestAnimationFrame: window.requestAnimationFrame.bind(window),
  cancelAnimationFrame: window.cancelAnimationFrame.bind(window),
  acquireVsCodeApi: () => api,
})

const { render } = await import("solid-js/web")
const { StoryProviders } = await import("../../webview-ui/src/stories/StoryProviders")
const { dict } = await import("../../webview-ui/src/i18n/en")
const { default: IndexingTab } = await import("../../webview-ui/src/components/settings/IndexingTab")

const saved: { scope: string; indexing: unknown }[] = []
const note = (scope: string) => (next: { indexing?: unknown }) => void saved.push({ scope, indexing: next.indexing })
const settle = async () => {
  await Promise.resolve()
  await window.happyDOM.waitUntilComplete()
}

const host = document.createElement("div")
document.body.append(host)
const dispose = render(
  () => (
    <StoryProviders
      config={{ indexing: { provider: "ollama" } }}
      globalConfig={{ indexing: { provider: "ollama" } }}
      projectConfig={{}}
      onGlobalConfigChange={note("global")}
      onProjectConfigChange={note("project")}
    >
      <IndexingTab />
    </StoryProviders>
  ),
  host as unknown as HTMLElement,
)

try {
  await settle()
  const text = () => host.textContent ?? ""
  const button = (label: string) => {
    const found = [...host.querySelectorAll("button")].find((item) => item.textContent?.trim() === label)
    assert.ok(found, `a button "${label}"`)
    return found
  }

  // Consent is the switch that starts indexing; the other one shows the button under the message box.
  const switches = [...host.querySelectorAll("input[role=switch]")]
  const names = switches.map((item) => host.querySelector(`#${item.getAttribute("aria-labelledby")}`)?.textContent)
  assert.deepEqual(names, [dict["settings.indexing.enable.title"], dict["settings.indexing.showButton.title"]])
  assert.ok(!/Enable globally|Enable for this project/.test(text()), "no switch the editor ignores")

  // The scope says what it does, and a change is saved there and only there.
  assert.ok(text().includes(dict["settings.indexing.scope.global"]))
  const address = () => {
    const found = host.querySelector<HTMLInputElement>('input[placeholder="http://localhost:11434"]')
    assert.ok(found, "the address field")
    return found
  }
  const write = async (value: string) => {
    const input = address()
    input.value = value
    for (const type of ["input", "change", "blur", "focusout"])
      input.dispatchEvent(new window.Event(type, { bubbles: true }) as never)
    await settle()
  }
  await write("http://all")
  button(dict["settings.config.scope.local"]).click()
  await settle()
  assert.ok(text().includes(dict["settings.indexing.scope.project"]))
  await write("http://this")
  const places = saved.map((item) => [item.scope, (item.indexing as { ollama?: { baseUrl?: string } }).ollama?.baseUrl])
  assert.deepEqual(
    [places[0], places.at(-1)],
    [
      ["global", "http://all"],
      ["project", "http://this"],
    ],
  )
  assert.ok(!JSON.stringify(saved).includes("enabled"), "no setting the editor ignores is written")
} finally {
  dispose()
}
process.exit(0)

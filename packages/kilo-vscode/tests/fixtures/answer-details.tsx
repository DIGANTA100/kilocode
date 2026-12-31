/** @jsxImportSource solid-js */
// kilocode_change - new file (CannonBolt IQ-020): the line under an answer, rendered.
import assert from "node:assert/strict"
import { Window } from "happy-dom"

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
  HTMLHeadElement: window.HTMLHeadElement,
  SVGElement: window.SVGElement,
  ShadowRoot: window.ShadowRoot,
  CustomEvent: window.CustomEvent,
  MessageEvent: window.MessageEvent,
  Event: window.Event,
  MutationObserver: window.MutationObserver,
  ResizeObserver: window.ResizeObserver,
  IntersectionObserver: window.IntersectionObserver,
  requestAnimationFrame: window.requestAnimationFrame.bind(window),
  cancelAnimationFrame: window.cancelAnimationFrame.bind(window),
  getComputedStyle: window.getComputedStyle.bind(window),
})

const { createSignal } = await import("solid-js")
const { render } = await import("solid-js/web")
const { AnswerDetails } = await import("../../webview-ui/src/components/chat/AnswerDetails")
const { DisplayContext } = await import("../../webview-ui/src/context/display")
const { LanguageContext } = await import("../../webview-ui/src/context/language")
const { ProviderContext } = await import("../../webview-ui/src/context/provider")
const { rememberProviderNames } = await import("../../webview-ui/src/utils/answer-details")
const { dict } = await import("../../webview-ui/src/i18n/en")
type Message = Parameters<typeof AnswerDetails>[0]["messages"][number]
type Part = ReturnType<Parameters<typeof AnswerDetails>[0]["parts"]>[number]

const t = (key: string, values: Record<string, unknown> = {}) =>
  (dict as Record<string, string>)[key]!.replace(/\{\{(\w+)\}\}/g, (_, name: string) => String(values[name]))

const [visible, setVisible] = createSignal(true)
const [steps, setSteps] = createSignal<Part[]>([])
const providers = { cannonbolt: { id: "cannonbolt", name: "CannonBolt", models: { "groq/small": { name: "Small" } } } }
const message = { id: "a1", role: "assistant", providerID: "cannonbolt", modelID: "cannonbolt/auto" } as Message
const step = (cached: number): Part =>
  ({
    id: `f${cached}`,
    messageID: "a1",
    type: "step-finish",
    route: "groq/small",
    tokens: { input: 1200, output: 30, reasoning: 10, cache: { read: cached, write: 0 } },
    time: { start: 0, end: 900, elapsed: 800 },
  }) as Part

const root = document.createElement("div")
document.body.append(root)
const dispose = render(
  () => (
    <LanguageContext.Provider value={{ t, locale: () => "en" } as never}>
      <ProviderContext.Provider value={{ providers: () => providers } as never}>
        <DisplayContext.Provider value={{ answerDetailsVisible: visible } as never}>
          <AnswerDetails messages={[message]} parts={steps} />
        </DisplayContext.Provider>
      </ProviderContext.Provider>
    </LanguageContext.Provider>
  ),
  root,
)
const line = () => root.querySelector('[data-component="answer-details"]')
const slot = (name: string) => root.querySelector(`[data-slot="answer-details-${name}"]`)

// Nothing answered yet: no line, not an empty one.
assert.equal(line(), null)

setSteps([step(0)])
assert.equal(slot("models")?.textContent, "Small · groq")
rememberProviderNames([{ id: "groq", friendlyName: "Groq" }])
assert.equal(slot("models")?.textContent, "Small · Groq")
assert.equal(slot("models")?.getAttribute("title"), "groq/small")
assert.equal(slot("tokens")?.textContent, "1.2K40")
assert.equal(slot("tokens")?.getAttribute("aria-label"), "1,200 tokens sent, 40 received")
assert.equal(slot("time")?.textContent, "0.8s")

// A second step: the sums grow, and the cached part is told.
setSteps([step(0), step(3000)])
assert.equal(slot("models")?.textContent, "Small · Groq")
assert.equal(slot("tokens")?.getAttribute("title"), "5,400 tokens sent (3,000 of them from cache), 80 received")
assert.equal(slot("time")?.textContent, "1.6s")

setVisible(false)
assert.equal(line(), null)
setVisible(true)
assert.ok(line())

dispose()
process.exit(0)

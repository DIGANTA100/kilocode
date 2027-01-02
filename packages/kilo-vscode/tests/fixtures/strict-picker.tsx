/** @jsxImportSource solid-js */
// kilocode_change - new file (CannonBolt IQ-018): the composer's model menu in strict mode, rendered.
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
  PointerEvent: window.PointerEvent,
  MouseEvent: window.MouseEvent,
  Event: window.Event,
  MutationObserver: window.MutationObserver,
  ResizeObserver: window.ResizeObserver,
  IntersectionObserver: window.IntersectionObserver,
  requestAnimationFrame: window.requestAnimationFrame.bind(window),
  cancelAnimationFrame: window.cancelAnimationFrame.bind(window),
  getComputedStyle: window.getComputedStyle.bind(window),
})

type Asked = { type: string; id?: string; action?: string }
const asked: Asked[] = []
Object.assign(globalThis, {
  acquireVsCodeApi: () => ({
    postMessage: (message: Asked) => asked.push(message),
    getState: () => undefined,
    setState: () => {},
  }),
})

const { createSignal } = await import("solid-js")
const { render } = await import("solid-js/web")
const { SessionContext } = await import("../../webview-ui/src/context/session")
const { ProviderContext } = await import("../../webview-ui/src/context/provider")
const { VSCodeProvider } = await import("../../webview-ui/src/context/vscode")
const { post } = await import("../../webview-ui/src/utils/webview-message")
const { STRICT_EVENT } = await import("../../webview-ui/agent-manager/control-center/open")
const { ProviderModelsSelector } = await import("../../webview-ui/src/components/chat/ProviderModelsSelector")
const { answerNames } = await import("../../webview-ui/src/utils/answer-details")

const settle = () => new Promise((resolve) => setTimeout(resolve, 10))
const answers: Record<string, unknown> = {
  "providers.list": [
    {
      id: "gemini",
      friendlyName: "Google AI Studio",
      accounts: [{ id: "a", enabled: true, hasKey: true }],
      models: [{ id: "flash", name: "Flash", verified: true, agentEnabled: true, chatEligible: true }],
    },
  ],
  "combos.list": [
    { id: "mine", name: "My combo", strategy: "priority", steps: [{ provider: "gemini", model: "flash" }] },
  ],
  "auto.list": [{ id: "cannonbolt/auto", name: "Auto", description: "The best one" }],
  "strict.get": { strictModel: false },
}
const answer = async () => {
  for (const message of asked.splice(0)) {
    if (message.type !== "gateway.request") continue
    const data = answers[message.action!]
    const ok = data !== undefined
    const rest = ok ? { data } : { error: "Unsupported Gateway-Lite action." }
    post({ type: "gateway.result", id: message.id, ok, ...rest })
  }
  await settle()
}

const [selected, setSelected] = createSignal({ providerID: "kilo", modelID: "auto-max" })
// A provider the agent reaches by itself, not through Gateway-Lite.
const claude = { id: "claude", name: "Claude", providerID: "anthropic", providerName: "Anthropic" }
const provider = {
  ready: () => true,
  models: () => [claude],
  connected: () => ["anthropic"],
  findModel: (wanted: { modelID: string } | null) => (wanted?.modelID === "claude" ? claude : undefined),
}
const root = document.createElement("div")
document.body.append(root)
render(
  () => (
    <VSCodeProvider>
      <SessionContext.Provider value={{ selected } as never}>
        <ProviderContext.Provider value={provider as never}>
          <ProviderModelsSelector />
        </ProviderContext.Provider>
      </SessionContext.Provider>
    </VSCodeProvider>
  ),
  root,
)
await settle()
await answer()

const trigger = () => root.querySelector<HTMLButtonElement>(".provider-model-trigger")!
const label = () => root.querySelector(".provider-model-trigger-label")?.textContent
const names = () => [...root.querySelectorAll(".provider-model-option-name")].map((node) => node.textContent)
const notes = () => [...root.querySelectorAll('.provider-model-popover p[role="status"]')].map((n) => n.textContent)

// Off: the default a new session uses, Auto, combos, and models, wherever they answer from.
assert.equal(label(), "Auto · default")
trigger().click()
await answer()
assert.deepEqual(names(), ["Auto · default", "Auto", "My combo", "Flash", "Claude"])
assert.deepEqual(notes(), [])

// Switched on in Combos: the open menu follows at once, and the automatic default needs a pick.
answers["strict.get"] = { strictModel: true }
window.dispatchEvent(new window.CustomEvent(STRICT_EVENT))
await answer()
assert.deepEqual(names(), ["Flash", "Claude"])
assert.equal(label(), "Pick a model")
assert.equal(trigger().title, "Strict mode is on. Pick one model before you send.")
assert.deepEqual(notes(), ["Strict mode is on. Pick one model before you send: combos and Auto are not used."])
assert.equal(root.querySelector("input")?.placeholder, "Search models")

// A combo chosen earlier needs a pick too, with one note and not two.
setSelected({ providerID: "cannonbolt", modelID: "cannonbolt/mine" })
await settle()
assert.equal(label(), "Pick a model")
assert.equal(notes().length, 1)

// One exact model is what strict mode wants.
setSelected({ providerID: "cannonbolt", modelID: "gemini/flash" })
await settle()
assert.equal(label(), "Google AI Studio · Flash")
assert.deepEqual(notes(), ["Strict mode is on. Only the model you pick is used. Combos and Auto are not listed."])
assert.equal(root.querySelector(".provider-model-stale"), null)

// A model of another provider doesn't go through Gateway-Lite.
setSelected({ providerID: "anthropic", modelID: "claude" })
await settle()
assert.equal(label(), "Anthropic (direct) · Claude")

// A gateway without the switch is not strict.
delete answers["strict.get"]
window.dispatchEvent(new window.Event("focus"))
await answer()
assert.deepEqual(names(), ["Auto · default", "Auto", "My combo", "Flash", "Claude"])
assert.equal(label(), "Anthropic (direct) · Claude")

// CannonBolt IQ-020: the line under an answer names the provider as this menu does.
assert.deepEqual(answerNames({ providerID: "cannonbolt", modelID: "gemini/flash" }, undefined), {
  model: "flash",
  provider: "Google AI Studio",
})

process.exit(0)

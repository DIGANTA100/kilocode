/** @jsxImportSource solid-js */
// kilocode_change - new file (CannonBolt SC-009): the privacy switch in Usage, rendered.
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

const { render } = await import("solid-js/web")
const { PrivacyCard } = await import("../../webview-ui/agent-manager/control-center/PrivacyCard")
type Client = Parameters<typeof PrivacyCard>[0]["client"]

const settle = () => new Promise((resolve) => setTimeout(resolve, 10))
const mount = async (answer: (action: string, payload?: Record<string, unknown>) => Promise<unknown>) => {
  const calls: Array<[string, unknown]> = []
  const root = document.createElement("div")
  document.body.append(root)
  const client = {
    request: (action: string, options?: { payload?: Record<string, unknown> }) => {
      calls.push([action, options?.payload])
      return answer(action, options?.payload)
    },
  } as unknown as Client
  const dispose = render(() => <PrivacyCard client={client} />, root)
  await settle()
  const input = () => root.querySelector<HTMLInputElement>('input[role="switch"]')
  const click = async () => {
    input()!.click()
    await settle()
  }
  return { root, calls, input, click, dispose }
}

{
  const card = await mount(async (action, payload) => (action === "privacy.get" ? { maskSecrets: true } : payload))
  assert.equal(card.input()?.checked, true)
  assert.match(card.root.textContent ?? "", /replaced by placeholders/)
  await card.click()
  assert.deepEqual(card.calls, [
    ["privacy.get", undefined],
    ["privacy.set", { maskSecrets: false }],
  ])
  assert.equal(card.input()?.checked, false)
  assert.match(card.root.textContent ?? "", /leave this computer as they are/)
  card.dispose()
}

// A switch that could not be saved goes back and says so: it never shows a state that is not in force.
{
  const card = await mount(async (action) => {
    if (action === "privacy.get") return { maskSecrets: true }
    throw new Error("Gateway-Lite is not running.")
  })
  await card.click()
  assert.equal(card.input()?.checked, true)
  assert.match(card.root.textContent ?? "", /replaced by placeholders/)
  assert.equal(
    card.root.querySelector('[role="alert"]')?.textContent,
    "The setting was not changed. Gateway-Lite is not running.",
  )
  card.dispose()
}

// A gateway without the setting: no card, instead of a wrong state.
{
  const card = await mount(async () => {
    throw new Error("Unsupported Gateway-Lite action.")
  })
  assert.equal(card.root.textContent, "")
  card.dispose()
}

process.exit(0)

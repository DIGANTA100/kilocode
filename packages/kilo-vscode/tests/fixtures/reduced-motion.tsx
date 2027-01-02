// kilocode_change - new file (CannonBolt): useReducedMotion follows the system's setting and the editor's own
import assert from "node:assert/strict"
import { Window } from "happy-dom"

const window = new Window({ url: "https://cannonbolt.test" })
Object.assign(globalThis, {
  window,
  document: window.document,
  navigator: window.navigator,
  Node: window.Node,
  Element: window.Element,
  HTMLElement: window.HTMLElement,
  MutationObserver: window.MutationObserver,
})
const system = Object.assign(new EventTarget(), { matches: false, media: "" })
window.matchMedia = (() => system) as never

const { render } = await import("solid-js/web")
const { useReducedMotion } = await import("../../../kilo-ui/src/hooks/use-reduced-motion")

const host = window.document.createElement("div")
window.document.body.append(host)
const View = () => {
  const reduced = useReducedMotion()
  return <span>{reduced() ? "still" : "moving"}</span>
}
const dispose = render(() => <View />, host as unknown as HTMLElement)
const settle = () => new Promise((resolve) => setTimeout(resolve, 20))

await settle()
assert.equal(host.textContent, "moving")
window.document.body.classList.add("vscode-reduce-motion")
await settle()
assert.equal(host.textContent, "still", "the editor's setting was turned on")
window.document.body.classList.remove("vscode-reduce-motion")
await settle()
assert.equal(host.textContent, "moving", "and off again")
system.matches = true
system.dispatchEvent(Object.assign(new Event("change"), { matches: true }))
await settle()
assert.equal(host.textContent, "still", "the system's setting")
dispose()
process.exit(0)

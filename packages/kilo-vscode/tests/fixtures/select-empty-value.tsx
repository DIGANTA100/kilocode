// kilocode_change - new file (CannonBolt): a select whose current choice has an empty value names it
import assert from "node:assert/strict"
import { Window } from "happy-dom"

const window = new Window({ url: "https://kilo.test" })
Object.assign(globalThis, {
  window,
  document: window.document,
  navigator: window.navigator,
  HTMLElement: window.HTMLElement,
  HTMLButtonElement: window.HTMLButtonElement,
  HTMLSelectElement: window.HTMLSelectElement,
  Element: window.Element,
  SVGElement: window.SVGElement,
  Node: window.Node,
  Event: window.Event,
  MutationObserver: window.MutationObserver,
  ResizeObserver: window.ResizeObserver,
  requestAnimationFrame: window.requestAnimationFrame.bind(window),
  cancelAnimationFrame: window.cancelAnimationFrame.bind(window),
  getComputedStyle: window.getComputedStyle.bind(window),
})

const { createSignal } = await import("solid-js")
const { render } = await import("solid-js/web")
const { Select } = await import("@kilocode/kilo-ui/select")

// Settings > Agent Behaviour > Default Agent, as the tab builds it.
const options = [
  { value: "", label: "Default" },
  { value: "code", label: "code" },
]
const [current, setCurrent] = createSignal<(typeof options)[number] | undefined>(options[0])
const root = document.createElement("div")
document.body.append(root)
const dispose = render(
  () => <Select options={options} current={current()} value={(o) => o.value} label={(o) => o.label} />,
  root,
)
const shown = async () => {
  await new Promise((resolve) => setTimeout(resolve, 20))
  return root.querySelector('[data-slot="select-select-trigger-value"]')?.textContent
}
assert.equal(await shown(), "Default")
setCurrent(options[1])
assert.equal(await shown(), "code")
setCurrent(options[0])
assert.equal(await shown(), "Default")
setCurrent(undefined)
assert.equal(await shown(), "", "nothing chosen and no placeholder: nothing is made up")
dispose()
process.exit(0)

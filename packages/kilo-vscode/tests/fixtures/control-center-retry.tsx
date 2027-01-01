// kilocode_change - new file (CannonBolt): "Try again" in Combos and Usage after Gateway-Lite failed to start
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
  acquireVsCodeApi: () => ({ postMessage: () => {}, getState: () => undefined, setState: () => {} }),
})

const { render } = await import("solid-js/web")
const { VSCodeProvider } = await import("../../webview-ui/src/context/vscode")
const { SessionContext } = await import("../../webview-ui/src/context/session")
const { CombosPanel } = await import("../../webview-ui/agent-manager/control-center/CombosPanel")
const { UsagePanel } = await import("../../webview-ui/agent-manager/control-center/UsagePanel")

const zero = ["requests", "successes", "failures", "successRate", "tokensIn", "tokensOut", "failovers"]
const more = ["failoverRate", "avgLatencyMs", "p50LatencyMs", "p95LatencyMs", "estimatedShare", "tokensSaved"]
const summary = {
  range: "7d",
  from: "2026-06-01T00:00:00Z",
  to: "2026-06-08T00:00:00Z",
  totals: Object.fromEntries([...zero, ...more].map((key) => [key, 0])),
  series: [],
  byProvider: [],
  byCombo: [],
  byModel: [],
  byComboStep: [],
  byAccount: [],
}
// The core extension as src/gateway.js does it: a request starts a gateway that failed only when it says `retry`.
const gateway = { running: false, log: [] as string[] }
const client = {
  request: async (action: string, options: { payload?: { retry?: boolean } } = {}) => {
    if (options.payload?.retry === true) gateway.running = true
    gateway.log.push(`${action} ${gateway.running ? "answered" : "refused"}`)
    if (!gateway.running) throw new Error("Gateway-Lite is not running yet.")
    if (action === "usage.summary") return summary
    return []
  },
  dispose: () => {},
}

const root = document.createElement("div")
document.body.append(root)
const text = () => root.textContent ?? ""
const until = async (what: string, check: () => unknown) => {
  const end = Date.now() + 5000
  while (!check()) {
    assert(Date.now() < end, `${what}\n${text()}\n${JSON.stringify(gateway.log)}`)
    await new Promise((resolve) => setTimeout(resolve, 5))
  }
}
const again = () =>
  [...root.querySelectorAll("button")].find((item) => item.textContent === "Try again") as HTMLElement | undefined

const panels = [
  [
    "Combos",
    "combos.stats",
    () => (
      <CombosPanel
        client={client as never}
        providers={[]}
        reloadProviders={async () => {}}
        onCombos={() => {}}
        openProviders={() => {}}
      />
    ),
  ],
  ["Usage", "usage.requests", () => <UsagePanel client={client as never} combos={[]} providers={[]} />],
] as const
for (const [name, rest, Panel] of panels) {
  gateway.running = false
  gateway.log = []
  const dispose = render(
    () => (
      <VSCodeProvider>
        <SessionContext.Provider value={{} as never}>
          <Panel />
        </SessionContext.Provider>
      </VSCodeProvider>
    ),
    root,
  )
  await until(`${name} says it could not be loaded`, () => text().includes(`${name} could not be loaded`) && again())
  // Loading by itself never starts a gateway the user may have a reason to keep stopped.
  assert.equal(gateway.running, false)
  gateway.log = []
  again()!.click()
  await until(`${name} loads after Try again`, () => !text().includes("could not be loaded"))
  await until(`${name} asks for the rest`, () => gateway.log.some((line) => line.startsWith(rest)))
  assert.ok(
    gateway.log.every((line) => line.endsWith("answered")),
    gateway.log.join("; "),
  )
  dispose()
  root.replaceChildren()
}
process.exit(0)

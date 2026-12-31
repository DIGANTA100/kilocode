// kilocode_change - new file (CannonBolt GW-035): the last 24 hours on a provider's card and page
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

// A stand-in for Gateway-Lite: the providers it lists, and how they did.
const requests: string[] = []
const provider = (id: string, connected: boolean) => ({
  id,
  friendlyName: id.toUpperCase(),
  enabled: true,
  models: [],
  breaker: { state: "ready", failuresInRow: 0, threshold: 3 },
  accounts: connected
    ? [{ id: `${id}-1`, label: "Key", enabled: true, priority: 0, hasKey: true, state: "ready" }]
    : [],
})
const hours = Array.from({ length: 24 }, (_, index) => ({
  at: `2026-06-10T${String(index).padStart(2, "0")}`,
  ok: index === 23 ? 9 : 0,
  failed: index === 22 ? 1 : 0,
}))
const report = {
  recording: true,
  providers: {
    groq: {
      attempts: 10,
      failed: 1,
      successRate: 0.9,
      p50LatencyMs: 1200,
      p95LatencyMs: 4100,
      hours,
      breaker: { state: "ready", failuresInRow: 1, threshold: 3, reason: "HTTP 503" },
    },
  } as Record<string, unknown>,
}
const state = { health: { ok: true, data: report } as { ok: boolean; data?: unknown; error?: string } }
const handle = (action: string) => {
  if (action === "providers.list")
    return { ok: true, data: [provider("groq", true), provider("mistral", true), provider("cerebras", false)] }
  if (action === "local.detect") return { ok: true, data: { runtimes: [], notAnswering: [] } }
  if (action === "usage.health") return structuredClone(state.health)
  return { ok: true, data: {} }
}
Object.defineProperty(globalThis, "acquireVsCodeApi", {
  value: () => ({
    postMessage: (message: Request) => {
      if (message.type !== "gateway.request") return
      requests.push(message.action)
      setTimeout(() => post({ type: "gateway.result", id: message.id, ...handle(message.action) }), 0)
    },
    getState: () => undefined,
    setState: () => {},
  }),
})

const { render } = await import("solid-js/web")
const { post } = await import("../../webview-ui/src/utils/webview-message")
const { VSCodeProvider } = await import("../../webview-ui/src/context/vscode")
const { ProvidersModal } = await import("../../webview-ui/agent-manager/ProvidersModal")

const root = document.createElement("div")
document.body.append(root)
const text = () => root.textContent ?? ""
const until = async (what: string, check: () => unknown) => {
  const end = Date.now() + 5000
  while (!check()) {
    assert(
      Date.now() < end,
      `${what}
${text()}
${JSON.stringify(requests)}`,
    )
    await new Promise((resolve) => setTimeout(resolve, 5))
  }
}
const card = (name: string) =>
  [...root.querySelectorAll("article.am-providers-provider")].find((item) =>
    item.textContent?.includes(name),
  ) as unknown as HTMLElement
const line = (name: string) => card(name)?.querySelector(".am-providers-uptime")?.textContent
const press = (label: string) =>
  ([...root.querySelectorAll("button")].find((item) => item.textContent?.trim() === label) as HTMLElement).click()
const section = () => root.querySelector(".am-providers-uptime-card")

const dispose = render(
  () => (
    <VSCodeProvider>
      <ProvidersModal embedded onClose={() => {}} />
    </VSCodeProvider>
  ),
  root,
)
try {
  // The grid: rate and times, "no requests" for a connected provider, nothing for one that isn't.
  await until("the card says how it did", () => line("GROQ") === "90% answered · p50 1.20 s · p95 4.10 s")
  assert.equal(line("MISTRAL"), "No requests in 24 h")
  assert.equal(line("CEREBRAS"), undefined)

  // Its page: the four figures and an hour each.
  card("GROQ").click()
  // The list was read before the last failure; the answer that comes after it knows better.
  await until("the section has the newest state", () => section()?.textContent?.includes("1 of 3 failures in a row"))
  assert.deepEqual(
    [...section()!.querySelectorAll("dl > div")].map((item) => item.textContent),
    ["Answered90%", "Typical time (p50)1.20 s", "Slow answers (p95)4.10 s", "State1 of 3 failures in a row"],
  )
  assert.equal(section()!.querySelectorAll(".am-providers-uptime-strip i").length, 24)
  assert.equal(section()!.querySelector("p")?.textContent, "9 of 10 requests answered in the last 24 hours.")

  // The notice above the section goes by the same answer.
  assert.equal(root.querySelector(".am-providers-breaker strong")?.textContent, "1 of 3 failures in a row")

  // A new list asks again, and the breaker that comes with it shows at once.
  report.providers.groq = {
    ...(report.providers.groq as object),
    breaker: { state: "resting", failuresInRow: 3, threshold: 3, reason: "HTTP 503", secondsLeft: 40 },
  }
  press("← All providers")
  press("↻ Refresh")
  await until("the card says it rests", () => line("GROQ")?.startsWith("Resting · back in 40 s · 90% answered"))

  // Gateway-Lite can't say: the last figures stay with the new list's breaker, and no error is shown for it.
  state.health = { ok: false, error: "nope" }
  const asked = requests.filter((action) => action === "usage.health").length
  press("↻ Refresh")
  await until("it asked again", () => requests.filter((action) => action === "usage.health").length > asked)
  await new Promise((resolve) => setTimeout(resolve, 30))
  assert.equal(line("GROQ"), "90% answered · p50 1.20 s · p95 4.10 s")
  assert(!text().includes("nope"))

  // The usage ledger is off: nothing on the cards, and the page says why.
  state.health = { ok: true, data: { recording: false, providers: {} } }
  press("↻ Refresh")
  await until("the lines are gone", () => line("GROQ") === undefined && line("MISTRAL") === undefined)
  card("GROQ").click()
  await until("the page says why", () => section()?.textContent?.includes("Usage recording is off"))
  console.log("providers uptime ok")
} finally {
  dispose()
  await window.happyDOM.close()
}

/** @jsxImportSource solid-js */
// kilocode_change - new file (CannonBolt GW-026): the budget card in Usage, rendered.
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

const { createSignal } = await import("solid-js")
const { render } = await import("solid-js/web")
const { BudgetCard } = await import("../../webview-ui/agent-manager/control-center/BudgetCard")
type Client = Parameters<typeof BudgetCard>[0]["client"]

const settle = () => new Promise((resolve) => setTimeout(resolve, 10))
const view = {
  daily: 5,
  monthly: null,
  action: "warn",
  free: ["nvidia"],
  todayUsd: 4.5,
  monthUsd: 12,
  state: "near",
  billing: { groq: "paid", nvidia: "free", "openai-codex": "included", mistral: "paid" },
}
const account = { id: "a", label: "a", enabled: true, hasKey: true }
const providers = [
  { id: "groq", friendlyName: "Groq", accounts: [account] },
  { id: "nvidia", friendlyName: "NVIDIA", accounts: [account] },
  { id: "openai-codex", friendlyName: "Codex", accounts: [account] },
  { id: "mistral", friendlyName: "Mistral", accounts: [] },
]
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
  const [refreshed, setRefreshed] = createSignal(0)
  const dispose = render(() => <BudgetCard client={client} providers={providers} refreshed={refreshed()} />, root)
  await settle()
  const text = () => root.textContent ?? ""
  const fields = () => [...root.querySelectorAll<HTMLInputElement>('input[type="text"]')]
  const type = async (index: number, value: string) => {
    fields()[index]!.value = value
    fields()[index]!.dispatchEvent(new window.Event("input", { bubbles: true }) as unknown as Event)
    await settle()
  }
  const save = () => root.querySelector<HTMLButtonElement>('button[type="submit"]')!
  const submit = async () => {
    root
      .querySelector("form")!
      .dispatchEvent(new window.Event("submit", { bubbles: true, cancelable: true }) as unknown as Event)
    await settle()
  }
  const refresh = async () => {
    setRefreshed((count) => count + 1)
    await settle()
  }
  return { root, calls, text, fields, type, save, submit, refresh, dispose }
}

// It shows what was spent, what is left, and only the connected providers whose key may cost money.
{
  let current: Record<string, unknown> = view
  const card = await mount(async (action, payload) => {
    if (action === "budget.set") current = { ...current, ...payload }
    return current
  })
  assert.match(card.text(), /Today\$4\.50 of \$5\.00/)
  assert.match(card.text(), /This month\$12\.00/)
  assert.equal(card.root.querySelectorAll('[role="meter"]').length, 1)
  assert.equal(card.root.querySelector('[role="meter"]')?.getAttribute("aria-valuenow"), "90")
  const switches = [...card.root.querySelectorAll<HTMLInputElement>('input[role="switch"]')]
  assert.deepEqual(
    switches.map((item) => [item.getAttribute("aria-label"), item.checked]),
    [
      ["Groq is on a free plan", false],
      ["NVIDIA is on a free plan", true],
    ],
  )
  assert.equal(card.save().disabled, true)

  // What you are typing stays when the page reads its figures again.
  await card.type(1, "50")
  current = { ...current, todayUsd: 4.75 }
  await card.refresh()
  assert.match(card.text(), /\$4\.75/)
  assert.equal(card.fields()[1]!.value, "50")
  await card.submit()
  assert.deepEqual(card.calls.at(-1), ["budget.set", { daily: 5, monthly: 50, action: "warn" }])
  assert.equal(card.save().disabled, true)

  // An amount it can't read is not sent.
  const before = card.calls.length
  await card.type(0, "1,5")
  assert.match(card.text(), /Enter an amount/)
  assert.equal(card.save().disabled, true)
  await card.submit()
  assert.equal(card.calls.length, before)

  // Emptied: no limit. And a key marked as free leaves the typed limits alone.
  await card.type(0, "")
  card.root.querySelectorAll<HTMLInputElement>('input[role="switch"]')[0]!.click()
  await settle()
  assert.deepEqual(card.calls.at(-1), ["budget.set", { free: ["nvidia", "groq"] }])
  assert.equal(card.fields()[0]!.value, "")
  await card.submit()
  assert.deepEqual(card.calls.at(-1), ["budget.set", { daily: null, monthly: 50, action: "warn" }])
  card.dispose()
}

// A budget that could not be saved says so and keeps what was typed.
{
  const card = await mount(async (action) => {
    if (action === "budget.get") return view
    throw new Error("The budget could not be saved. Try again.")
  })
  await card.type(0, "9")
  await card.submit()
  assert.equal(
    card.root.querySelector('[role="alert"]')?.textContent,
    "The budget was not changed. The budget could not be saved. Try again.",
  )
  assert.equal(card.fields()[0]!.value, "9")
  card.dispose()
}

// A gateway without budgets: no card.
{
  const card = await mount(async () => {
    throw new Error("Unsupported Gateway-Lite action.")
  })
  assert.equal(card.text(), "")
  card.dispose()
}

process.exit(0)

// kilocode_change - new file (CannonBolt GW-038): a second key for a provider whose models are already in Agent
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

type Payload = Record<string, unknown>
type Request = { type: string; id: string; action: string; providerId?: string; payload?: Payload }
type Account = { id: string; label: string; enabled: boolean; priority: number; hasKey: boolean; state: string }

const account = (id: string): Account => ({ id, label: id, enabled: true, priority: 0, hasKey: true, state: "ready" })
const state = {
  /** The accounts whose key works. */
  works: [] as string[],
  accounts: [] as Account[],
  models: [] as Array<{ id: string; verified?: boolean; agentEnabled?: boolean }>,
}
const handle = (request: Request): unknown => {
  if (request.action === "providers.list")
    return structuredClone([
      {
        id: "groq",
        friendlyName: "Groq",
        authStyle: "bearer",
        enabled: true,
        accounts: state.accounts,
        models: state.models,
      },
    ])
  if (request.action === "local.detect") return { runtimes: [], notAnswering: [] }
  if (request.action === "account.add") state.accounts = [...state.accounts, account("new")]
  // Like Gateway-Lite: a test tries every account, and passes when one of them answers.
  if (request.action === "provider.test") {
    const accountIds = state.accounts.map((item) => item.id).filter((id) => state.works.includes(id))
    const model = state.models.find((item) => item.id === request.payload?.modelId)
    if (model) model.verified = accountIds.length > 0
    return accountIds.length
      ? { ok: true, category: "working", status: 200, accountId: accountIds[0], accountIds }
      : { ok: false, category: "auth", status: 401, message: "Invalid API key" }
  }
  return {}
}
Object.defineProperty(globalThis, "acquireVsCodeApi", {
  value: () => ({
    postMessage: (message: Request) => {
      if (message.type !== "gateway.request") return
      setTimeout(() => post({ type: "gateway.result", id: message.id, ok: true, data: handle(message) }), 0)
    },
    getState: () => undefined,
    setState: () => {},
  }),
})

const { render } = await import("solid-js/web")
const { post } = await import("../../webview-ui/src/utils/webview-message")
const { VSCodeProvider } = await import("../../webview-ui/src/context/vscode")
const { ProvidersModal } = await import("../../webview-ui/agent-manager/ProvidersModal")

const until = async (what: string, check: () => unknown) => {
  const end = Date.now() + 8000
  while (!check()) {
    assert(Date.now() < end, `${what}\n${document.body.textContent}`)
    await new Promise((resolve) => setTimeout(resolve, 5))
  }
}
const button = (label: string) =>
  [...document.querySelectorAll("button")].filter((item) => item.textContent?.trim() === label && !item.disabled).at(-1)
const press = async (label: string) => {
  await until(`a "${label}" button`, () => button(label))
  button(label)!.click()
}

/** Adds a key to Groq and returns what the wizard's last step says. */
async function connect(accounts: string[], works: string[], models: typeof state.models): Promise<string> {
  Object.assign(state, { accounts: accounts.map(account), works, models })
  const root = document.createElement("div")
  document.body.append(root)
  const dispose = render(
    () => (
      <VSCodeProvider>
        <ProvidersModal embedded onClose={() => {}} />
      </VSCodeProvider>
    ),
    root,
  )
  try {
    await until("Groq is listed", () => root.querySelector("article.am-providers-provider"))
    ;(root.querySelector("article.am-providers-provider") as unknown as HTMLElement).click()
    await press("＋ Add account")
    await press("Continue")
    await until("asks for a key", () => root.querySelector('input[type="password"]'))
    const field = root.querySelector('input[type="password"]') as unknown as HTMLInputElement
    field.value = "a-new-key"
    field.dispatchEvent(new window.Event("input", { bubbles: true }) as unknown as Event)
    await press("Save and test")
    const result = () => root.querySelector(".am-wizard-test p")?.textContent ?? ""
    await until("shows the result", result)
    return result()
  } finally {
    dispose()
    root.remove()
  }
}

const inAgent = (id: string) => ({ id, verified: true, agentEnabled: true })
try {
  // Both answered and both are in Agent already: nothing to add, and nothing wrong with the key.
  assert.equal(
    await connect(["old"], ["old", "new"], [inAgent("a"), inAgent("b")]),
    "2 of 2 tested models answered. They are already in Agent.",
  )
  // The first key after a restore: the models are in Agent, the account is new.
  assert.equal(await connect([], ["new"], [inAgent("a")]), "1 of 1 tested model answered. It is already in Agent.")
  // The new key is refused. The old key still works, which must not hide it.
  assert.match(
    await connect(["old"], ["old"], [inAgent("a"), inAgent("b")]),
    /^None of the 2 tested models answered\. Check/,
  )
  // One of each: the new model is offered, and the other isn't left out of the count.
  assert.equal(
    await connect(["old"], ["old", "new"], [inAgent("a"), { id: "b" }]),
    "2 of 2 tested models answered. 1 is already in Agent. Add the rest:",
  )
  console.log("connect wizard ok")
} finally {
  await window.happyDOM.close()
}

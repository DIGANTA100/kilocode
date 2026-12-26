// kilocode_change - new file (CannonBolt PV-021): Reconnect signs in again into the same account, for every provider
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
type Request = { type: string; id: string; action: string; providerId?: string; accountId?: string; payload?: Payload }
type Result = { ok: boolean; data?: unknown; error?: string }

// A stand-in for Gateway-Lite: it keeps the accounts, and answers each request a moment later.
const requests: Request[] = []
const names: Record<string, string> = {
  "openai-codex": "OpenAI Codex",
  "grok-build": "Grok Build",
  antigravity: "Antigravity",
  "github-copilot": "GitHub Copilot",
  cursor: "Cursor",
  "codebuddy-intl": "CodeBuddy Intl",
  groq: "Groq",
}
const account = (id: string, extra: Payload = {}) => ({
  id,
  label: `Label ${id}`,
  identifier: "me@example.test",
  enabled: true,
  priority: 0,
  hasKey: true,
  state: "error",
  waitsForUser: "expired",
  lastError: "Reconnect it in Providers.",
  ...extra,
})
const state = {
  providers: Object.entries(names).map(([id, friendlyName]) => ({
    id,
    friendlyName,
    enabled: true,
    models: [],
    accounts: [account(`${id}-old`)] as Payload[],
  })),
  refusal: undefined as string | undefined,
}
const reset = () => {
  requests.length = 0
  state.refusal = undefined
  for (const provider of state.providers) provider.accounts = [account(`${provider.id}-old`)]
}
const session = {
  sessionId: "s1",
  expiresIn: 600,
  interval: 0,
  userCode: "CODE",
  verificationUrl: "https://sign.in.test",
}
const signedIn = { authorized: true, credential: "new-credential", identifier: "me@example.test" }
const reconnect = (request: Request): Result => {
  if (state.refusal) return { ok: false, error: state.refusal }
  const found = state.providers
    .find((item) => item.id === request.providerId)
    ?.accounts.find((item) => item.id === (request.accountId ?? request.payload?.accountId))
  Object.assign(found ?? {}, { state: "ready", waitsForUser: undefined, lastError: undefined })
  return { ok: true, data: found }
}
const handle = (request: Request): Result => {
  const { action } = request
  if (action === "providers.list") return { ok: true, data: structuredClone(state.providers) }
  if (action === "local.detect") return { ok: true, data: { runtimes: [], notAnswering: [] } }
  if (action === "account.patch") return reconnect(request)
  if (action === "copilot.oauth.poll") {
    const saved = reconnect(request)
    return saved.ok ? { ok: true, data: { authorized: true, account: { label: "x" } } } : saved
  }
  if (action === "account.test") return { ok: true, data: { ok: true, latencyMs: 12 } }
  if (action === "antigravity.oauth.start" || action === "codex.oauth.start" || action === "grok.browser.start")
    return { ok: true, data: { ...session, interval: 600, authorizationUrl: "https://sign.in.test" } }
  if (action.endsWith(".start")) return { ok: true, data: session }
  if (action === "codex.oauth.poll") return { ok: true, data: { pending: true } }
  if (/\.(poll|exchange|import)$/.test(action)) return { ok: true, data: signedIn }
  return { ok: true, data: {} }
}
Object.defineProperty(globalThis, "acquireVsCodeApi", {
  value: () => ({
    postMessage: (message: Request) => {
      if (message.type !== "gateway.request") return
      requests.push(message)
      setTimeout(() => post({ type: "gateway.result", id: message.id, ...handle(message) }), 0)
    },
    getState: () => undefined,
    setState: () => {},
  }),
})

const { render } = await import("solid-js/web")
const { post } = await import("../../webview-ui/src/utils/webview-message")
const { VSCodeProvider } = await import("../../webview-ui/src/context/vscode")
const { ProvidersModal } = await import("../../webview-ui/agent-manager/ProvidersModal")
const { GatewayStatus } = await import("../../webview-ui/agent-manager/control-center/GatewayStatus")

const root = document.createElement("div")
document.body.append(root)
const wait = (ms = 0) => new Promise((resolve) => setTimeout(resolve, ms))
const text = () => root.textContent ?? ""
const until = async (what: string, check: () => unknown, ms = 5000) => {
  const end = Date.now() + ms
  while (!check()) {
    assert(Date.now() < end, `${what}\n${text()}\n${JSON.stringify(requests.map((item) => item.action))}`)
    await wait(5)
  }
}
const buttons = () => [...root.querySelectorAll("button")] as unknown as HTMLButtonElement[]
const button = (label: string) => buttons().find((item) => item.textContent?.trim() === label)
const press = async (label: string) => {
  await until(`a "${label}" button can be pressed`, () => button(label) && !button(label)!.disabled)
  button(label)!.click()
}
const type = async (label: string, value: string) => {
  const find = () => root.querySelector(`[aria-label="${label}"]`) as unknown as HTMLInputElement | null
  await until(`a "${label}" field is shown`, find)
  find()!.value = value
  find()!.dispatchEvent(new window.Event("input", { bubbles: true }) as unknown as Event)
}
const sent = (action: string) => requests.filter((item) => item.action === action)
const pill = () => root.querySelector(".am-gateway-status") as unknown as HTMLElement
const row = () => root.querySelector(".am-providers-account") as unknown as HTMLElement
const open = async (name: string) => {
  if (button("← All providers")) button("← All providers")!.click()
  const card = () =>
    [...root.querySelectorAll("article.am-providers-provider")].find((item) => item.textContent?.includes(name))
  await until(`${name} is listed`, card)
  ;(card() as unknown as HTMLElement).click()
  await until(`${name} is open`, row)
}

/** Everything a person does after Reconnect, until the provider has signed them in. */
const finish: Record<string, () => Promise<void>> = {
  "openai-codex": async () => {
    await press("Sign in with OpenAI")
    await type("OAuth callback URL", "http://localhost:1455/auth/callback?code=1")
    await press("Complete authorization")
  },
  "grok-build": async () => {
    await until("xAI's page opens", () => sent("grok.browser.open").length)
    const code = root.querySelector("#cb-grok-browser-code") as unknown as HTMLInputElement
    code.value = "CODE"
    code.dispatchEvent(new window.Event("input", { bubbles: true }) as unknown as Event)
    await press("Complete sign-in and connect")
  },
  antigravity: async () => {
    await until("Google's page is linked", () => text().includes("Open Google authorization"))
    await type("OAuth callback URL", "http://localhost/callback?code=1")
    await press("Complete authorization")
  },
  "github-copilot": async () => {},
  cursor: async () => {
    await press("Import token")
    await type("Cursor session token", "opaque-value")
    await press("Validate and connect")
  },
  "codebuddy-intl": async () => {},
}

const dispose = render(
  () => (
    <VSCodeProvider>
      <GatewayStatus />
      <ProvidersModal embedded onClose={() => {}} />
    </VSCodeProvider>
  ),
  root,
)
try {
  // The sidebar's pill turns amber, and the grid says which providers it means.
  await until("the pill counts them", () => pill().textContent?.includes("7 accounts need you"))
  assert.equal(pill().dataset.state, "attention")
  await until("the tile says it", () => /1 connected · 1 account needs you/.test(text()))

  for (const [id, name] of Object.entries(names)) {
    if (id === "groq") continue
    reset()
    await open(name)
    await until(`${name} is signed out`, () => row().textContent?.includes("Needs you · Signed out"))
    await press("Reconnect")
    await until(`${name} says which account`, () => /Reconnecting m••••@example.test/.test(text()))
    await finish[id]()
    await until(`${name} is reconnected`, () => text().includes("Reconnected m••••@example.test."))
    assert.equal(sent("account.add").length, 0, `${name}: no second account`)
    const saved = id === "github-copilot" ? sent("copilot.oauth.poll") : sent("account.patch")
    assert.equal(saved.length, 1, `${name}: saved once`)
    assert.equal(saved[0].accountId ?? saved[0].payload?.accountId, `${id}-old`, `${name}: into the same account`)
    if (id !== "github-copilot") assert.equal(saved[0].payload?.key, "new-credential")
    assert.equal(sent("codex.oauth.cancel").length, 0, "a finished sign-in isn't cancelled")
    assert(!root.querySelector('[role="dialog"]'), `${name}: the dialog closed`)
    assert.match(row().textContent ?? "", /Connected/)
    await until("the pill follows at once", () => pill().textContent?.includes("6 accounts need you"), 1000)
  }

  // Someone else signed in: nothing is swapped, and the window says why.
  for (const id of ["antigravity", "github-copilot"]) {
    reset()
    state.refusal = "You signed in as you@example.test, but this account is me@example.test."
    await open(names[id])
    await until("still signed out", () => row().textContent?.includes("Needs you · Signed out"))
    await press("Reconnect")
    await finish[id]()
    await until(`${id}: says why`, () => text().includes("You signed in as you@example.test"))
    assert(!root.querySelector('[role="dialog"]'), `${id}: the dialog closed, so the reason is readable`)
    assert.match(row().textContent ?? "", /Needs you/)
    assert.equal(sent("account.add").length, 0)
  }

  // Add account after a cancelled Reconnect adds one.
  reset()
  await open("Antigravity")
  await press("Reconnect")
  await until("the sign-in is open", () => root.querySelector('[role="dialog"]'))
  await press("Cancel")
  await press("＋ Add account")
  await press("Continue")
  assert.doesNotMatch(text(), /Reconnecting/)
  await finish.antigravity()
  await until("a new account is added", () => sent("account.add").length === 1)
  assert.equal(sent("account.patch").length, 0)
  const added = sent("account.add")[0].payload
  assert.equal(added?.identifier, "me@example.test", "the new account knows who it belongs to")

  // xAI's code finishes a new Grok Build sign-in: one account, not two.
  reset()
  await open("Grok Build")
  await press("＋ Add account")
  await press("Continue")
  await press("Sign in with Grok Build")
  await finish["grok-build"]()
  await until("a new account is added", () => sent("account.add").length)
  await wait(50)
  assert.equal(sent("account.add").length, 1)

  // An API key: the row takes a new one, tries it, and shows what the provider said.
  reset()
  await open("Groq")
  await press("Reconnect")
  await until("asks for a key", () => text().includes("New API key"))
  assert(button("Save and test")!.disabled, "nothing to save yet")
  const field = root.querySelector('input[type="password"]') as unknown as HTMLInputElement
  field.value = "  a-new-key  "
  field.dispatchEvent(new window.Event("input", { bubbles: true }) as unknown as Event)
  await press("Save and test")
  await until("the key is tried", () => sent("account.test").length)
  assert.deepEqual(sent("account.patch")[0].payload, { key: "a-new-key" })
  assert.equal(sent("account.patch")[0].accountId, "groq-old")
  assert.equal(sent("account.test")[0].accountId, "groq-old")
  assert(!root.querySelector('[role="dialog"]'))

  // More credit isn't a sign-in: no button for it, except on Grok Build, which always has one.
  reset()
  state.providers.find((item) => item.id === "groq")!.accounts = [
    account("groq-old", { waitsForUser: "out-of-credit" }),
  ]
  await press("↻ Refresh models")
  await until("says out of credit", () => row().textContent?.includes("Needs you · Out of credit"))
  assert(!button("Reconnect"))

  // CodeBuddy takes both: an account with a key is asked for a key.
  reset()
  state.providers.find((item) => item.id === "codebuddy-intl")!.accounts = [account("codebuddy-key", { apiKey: true })]
  await open("CodeBuddy Intl")
  await press("↻ Refresh models")
  await press("Reconnect")
  await until("asks for a key", () => text().includes("New API key"))
  assert.equal(sent("codebuddy.oauth.start").length, 0)

  console.log("providers reconnect ok")
} finally {
  dispose()
  await window.happyDOM.close()
}

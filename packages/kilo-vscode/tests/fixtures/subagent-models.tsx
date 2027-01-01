/** @jsxImportSource solid-js */
// kilocode_change - new file (CannonBolt AG-029): choosing a sub-agent's model, and what each sub-agent used, rendered.
import assert from "node:assert/strict"
import { Window } from "happy-dom"
import type { AgentInfo, SessionModelUsage } from "../../webview-ui/src/types/messages"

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
  HTMLInputElement: window.HTMLInputElement,
  HTMLHeadElement: window.HTMLHeadElement,
  SVGElement: window.SVGElement,
  ShadowRoot: window.ShadowRoot,
  CustomEvent: window.CustomEvent,
  MessageEvent: window.MessageEvent,
  PointerEvent: window.PointerEvent,
  MouseEvent: window.MouseEvent,
  KeyboardEvent: window.KeyboardEvent,
  Event: window.Event,
  MutationObserver: window.MutationObserver,
  ResizeObserver: window.ResizeObserver,
  IntersectionObserver: window.IntersectionObserver,
  requestAnimationFrame: window.requestAnimationFrame.bind(window),
  cancelAnimationFrame: window.cancelAnimationFrame.bind(window),
  getComputedStyle: window.getComputedStyle.bind(window),
  acquireVsCodeApi: () => ({ postMessage: () => {}, getState: () => undefined, setState: () => {} }),
})

const { render } = await import("solid-js/web")
const { ConfigContext } = await import("../../webview-ui/src/context/config")
const { LanguageContext } = await import("../../webview-ui/src/context/language")
const { ProviderContext } = await import("../../webview-ui/src/context/provider")
const { SessionContext } = await import("../../webview-ui/src/context/session")
const { VSCodeProvider } = await import("../../webview-ui/src/context/vscode")
const { TaskUsage } = await import("../../webview-ui/src/components/chat/TaskUsage")
const { default: ModelsTab } = await import("../../webview-ui/src/components/settings/ModelsTab")

const settle = () => new Promise((resolve) => setTimeout(resolve, 20))
const providers = {
  cannonbolt: {
    id: "cannonbolt",
    name: "CannonBolt",
    models: {
      "auto-max": { id: "auto-max", name: "Auto · max" },
      "auto-fast": { id: "auto-fast", name: "Auto · fast" },
    },
  },
}
const provider = {
  providers: () => providers,
  models: () => [],
  connected: () => ["cannonbolt"],
  authStates: () => ({}),
  findModel: () => undefined,
  nameWhileLoading: () => undefined,
  failures: () => [],
  defaults: () => ({}),
  defaultSelection: () => ({ providerID: "cannonbolt", modelID: "auto-max" }),
  isModelValid: () => true,
  organizationId: () => undefined,
  ready: () => true,
  kiloUnavailable: () => false,
  loadFailed: () => false,
}
const agent = (name: string, mode: AgentInfo["mode"], hidden = false) => ({ name, mode, hidden }) as AgentInfo
const all = [
  agent("code", "primary"),
  agent("orchestrator", "primary"),
  agent("explore", "subagent"),
  agent("general", "subagent"),
  agent("title", "subagent", true),
  agent("compaction", "primary", true),
]
const config = {
  config: () => ({ agent: { explore: { model: "cannonbolt/auto-fast" } } }),
  settings: () => ({}),
  features: () => ({}),
  updateConfig: () => {},
  updateSetting: () => {},
}

const mount = async (view: () => unknown) => {
  const root = document.createElement("div")
  document.body.append(root)
  const dispose = render(
    () => (
      <VSCodeProvider>
        <LanguageContext.Provider value={{ t: (key: string) => key, locale: () => "en" } as never}>
          <ProviderContext.Provider value={provider as never}>
            <ConfigContext.Provider value={config as never}>
              <SessionContext.Provider value={{ agents: () => all.slice(0, 2), allAgents: () => all } as never}>
                {view() as never}
              </SessionContext.Provider>
            </ConfigContext.Provider>
          </ProviderContext.Provider>
        </LanguageContext.Provider>
      </VSCodeProvider>
    ),
    root,
  )
  await settle()
  return { root, dispose }
}

// Settings > Models: the modes, then the sub-agents, marked as such. The hidden ones stay out.
{
  const view = await mount(() => <ModelsTab />)
  const rows = [...view.root.querySelectorAll<HTMLElement>('[data-slot="settings-row"]')]
  const names = ["Code", "Orchestrator", "Explore", "General", "Title", "Compaction"]
  const found = rows.filter((row) => names.includes(row.dataset.searchLabel ?? ""))
  const badge = "settings.agentBehaviour.badge.subagent"
  assert.deepEqual(
    found.map((row) => [row.dataset.searchLabel, row.textContent?.includes(badge)]),
    [
      ["Code", false],
      ["Orchestrator", false],
      ["Explore", true],
      ["General", true],
    ],
  )
  view.dispose()
}

// The usage detail: each sub-agent with its agent, its models and its own numbers.
{
  const tokens = { input: 1200, output: 40, reasoning: 0, cache: { read: 300, write: 0 } }
  const zero = { input: 0, output: 0, cached: 0 }
  const usage = {
    sessionIDs: ["root", "a", "b"],
    totals: { steps: 4, cost: 0.5, tokens },
    models: [{ providerID: "cannonbolt", modelID: "auto-max", steps: 4, cost: 0.5, tokens }],
    subagents: [
      {
        sessionID: "a",
        title: "Find the parser (@explore subagent)",
        agent: "explore",
        steps: 1,
        cost: 0,
        tokens,
        models: [{ providerID: "cannonbolt", modelID: "auto-fast" }],
      },
      {
        sessionID: "b",
        title: "Old one",
        steps: 2,
        cost: 0.25,
        tokens,
        models: [
          { providerID: "cannonbolt", modelID: "auto-max" },
          { providerID: "cannonbolt", modelID: "auto-fast" },
        ],
      },
    ],
  } as unknown as SessionModelUsage

  const view = await mount(() => <TaskUsage tokens={zero} usage={usage} defaultOpen />)
  const list = () => view.root.querySelector('[data-slot="subagent-usage"]')
  const lines = [...(list()?.querySelectorAll(".task-header-usage-model") ?? [])].map((item) =>
    [...item.children].map((line) => line.textContent),
  )
  assert.deepEqual(lines, [
    ["Find the parser", "explore · Auto · fast", "1 step · $0.00", "In 1,200 · Out 40 · Cache R 300"],
    ["Old one", "Auto · max, Auto · fast", "2 steps · $0.25", "In 1,200 · Out 40 · Cache R 300"],
  ])
  view.dispose()

  const plain = await mount(() => <TaskUsage tokens={zero} usage={{ ...usage, subagents: undefined }} defaultOpen />)
  assert.equal(plain.root.querySelector('[data-slot="subagent-usage"]'), null)
  assert.ok(plain.root.querySelector(".task-header-usage-model"))
  plain.dispose()
}

process.exit(0)

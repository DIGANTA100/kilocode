// kilocode_change - new file (CannonBolt AG-025)
import assert from "node:assert/strict"
import { Window } from "happy-dom"
import type { AgentProjectSnapshot } from "../../webview-ui/src/types/messages"

const window = new Window()
Object.assign(globalThis, {
  window,
  document: window.document,
  Node: window.Node,
  Element: window.Element,
  HTMLElement: window.HTMLElement,
  HTMLHeadElement: window.HTMLHeadElement,
  SVGElement: window.SVGElement,
  customElements: window.customElements,
  Event: window.Event,
  MutationObserver: window.MutationObserver,
  ResizeObserver: window.ResizeObserver,
  getComputedStyle: window.getComputedStyle.bind(window),
  requestAnimationFrame: window.requestAnimationFrame.bind(window),
  cancelAnimationFrame: window.cancelAnimationFrame.bind(window),
})

const { render } = await import("solid-js/web")
const { LanguageContext } = await import("../../webview-ui/src/context/language")
const { VSCodeProvider } = await import("../../webview-ui/src/context/vscode")
const { ProjectsSection } = await import("../../webview-ui/agent-manager/ProjectsSection")
const { handleProjectMessage } = await import("../../src/agent-manager/project/messages")

const project = (id: string, active: boolean): AgentProjectSnapshot => ({
  id,
  root: `/${id}`,
  label: id,
  pinned: false,
  active,
  expanded: false,
  initialized: true,
  missing: false,
})
const posted: Array<{ type: string }> = []
Object.assign(globalThis, {
  acquireVsCodeApi: () => ({
    postMessage: (message: { type: string }) => posted.push(message),
    getState: () => undefined,
    setState: () => {},
  }),
})
const t = (key: string) => key
const noop = () => {}

const root = document.createElement("div")
document.body.append(root)
const dispose = render(
  () => (
    <VSCodeProvider>
      <LanguageContext.Provider value={{ t } as never}>
        <ProjectsSection
          projects={[project("one", false), project("two", true)]}
          t={t as never}
          bindings={{}}
          onAdd={noop}
          onCreateProject={noop}
          onClone={noop}
          onSelect={noop}
          onRemove={noop}
          onExpand={noop}
          onReorder={noop}
          onHistory={noop}
          onNew={noop}
          onCreate={noop}
          onSection={noop}
          onSettings={noop}
          count={() => undefined}
          baseBranch={() => "main"}
          body={() => <></>}
        />
      </LanguageContext.Provider>
    </VSCodeProvider>
  ),
  root,
)

const button = [...root.querySelectorAll("button")].find((item) => item.textContent?.trim() === "Settings")
assert(button, "Missing the Settings button")
posted.length = 0
button.click()
assert.equal(posted.length, 1)

// The host opens the settings page from this message.
const opened: unknown[][] = []
const handled = await handleProjectMessage(
  posted[0] as never,
  { openSettings: (...args: unknown[]) => opened.push(args) } as never,
)
assert(handled, `The host ignores ${posted[0].type}`)
assert.deepEqual(opened, [["agentBehaviour", "two"]])

dispose()
await window.happyDOM.close()

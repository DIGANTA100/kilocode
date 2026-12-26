// kilocode_change - new file (CannonBolt AG-021): the toolbar of a worktree with one session
import assert from "node:assert/strict"
import { Window } from "happy-dom"
import type { TabBarProps } from "../../webview-ui/agent-manager/TabBar"

const window = new Window({ url: "http://localhost" })
Object.defineProperty(window, "origin", { value: window.location.origin })
Object.assign(globalThis, {
  window,
  document: window.document,
  navigator: window.navigator,
  Node: window.Node,
  Element: window.Element,
  HTMLElement: window.HTMLElement,
  HTMLHeadElement: window.HTMLHeadElement,
  HTMLButtonElement: window.HTMLButtonElement,
  MutationObserver: window.MutationObserver,
  ResizeObserver: window.ResizeObserver,
  IntersectionObserver: window.IntersectionObserver,
  CustomEvent: window.CustomEvent,
  Event: window.Event,
  MouseEvent: window.MouseEvent,
  MessageEvent: window.MessageEvent,
  getComputedStyle: window.getComputedStyle.bind(window),
  requestAnimationFrame: window.requestAnimationFrame.bind(window),
  cancelAnimationFrame: window.cancelAnimationFrame.bind(window),
  acquireVsCodeApi: () => ({ postMessage() {}, getState() {}, setState() {} }),
})

const { render } = await import("solid-js/web")
const { createSignal } = await import("solid-js")
const { VSCodeProvider } = await import("../../webview-ui/src/context/vscode")
const { LanguageProvider } = await import("../../webview-ui/src/context/language")
const { TabBar } = await import("../../webview-ui/agent-manager/TabBar")
const { LOCAL } = await import("../../webview-ui/agent-manager/navigate")
const root = document.createElement("div")
document.body.append(root)

const [selection, setSelection] = createSignal<string | null>("wt")
const [ids, setIds] = createSignal(["ses-1"])
const [empty, setEmpty] = createSignal(false)
const [review, setReview] = createSignal(false)
const off = () => false
const noop = () => {}
let applied = 0
const props = {
  t: (key: string) => key,
  bindings: () => ({}),
  selection,
  empty,
  collapsed: false,
  onToggleSidebar: noop,
  scroll: { setRef: noop, showLeft: off, showRight: off },
  ids,
  renderTab: (id: string) => <span class="test-tab">{id}</span>,
  newTab: () => <button aria-label="new session" />,
  onDragStart: noop,
  onDragEnd: noop,
  onDragOver: noop,
  onRelease: noop,
  overlay: () => undefined,
  localStats: () => undefined,
  worktreeStats: () => ({ wt: { worktreeId: "wt", files: 1, additions: 3, deletions: 0 } }),
  applyState: () => undefined,
  reviewScope: () => "branch",
  onApply: () => applied++,
  onOpen: noop,
  runStatuses: () => ({}),
  runConfigured: off,
  onRun: noop,
  onConfigureRun: noop,
  diffOpen: off,
  browserOpen: off,
  browserAutomation: off,
  onToggleBrowser: noop,
  reviewActive: review,
  onToggleDiff: noop,
  prStatus: () => undefined,
  prOpen: off,
  onTogglePR: noop,
  documentsOpen: off,
  documentsAvailable: off,
  onToggleDocuments: noop,
  subagentsAvailable: off,
  subagentsOpen: off,
  onToggleSubagents: noop,
  terminalDestination: () => "panel",
  terminalDestinationActive: off,
  terminalKeybind: () => "",
  onTerminalDestinationOpen: noop,
  onTerminalDestinationChoose: noop,
  track: () => noop,
} as unknown as TabBarProps

render(
  () => (
    <VSCodeProvider>
      <LanguageProvider>
        <TabBar {...props} />
      </LanguageProvider>
    </VSCodeProvider>
  ),
  root,
)
const button = (label: string) => root.querySelector<HTMLButtonElement>(`button[aria-label="${label}"]`)
const tabs = () => [...root.querySelectorAll(".test-tab")].map((tab) => tab.textContent)

const apply = button("agentManager.apply.globalButton")
assert.ok(apply, "a worktree with one session can be applied")
apply.click()
assert.equal(applied, 1)
assert.ok(button("agentManager.diff.toggle"), "and its changes can be opened")
assert.ok(button("new session"))
assert.deepEqual(tabs(), [], "a lone session has no tab")
assert.equal(root.querySelector("[role=tablist]"), null)

setIds(["ses-1", "ses-2"])
assert.deepEqual(tabs(), ["ses-1", "ses-2"])
setIds(["ses-1"])
setReview(true)
assert.deepEqual(tabs(), ["ses-1"], "an open review shows the way back to the session")
setReview(false)

setSelection(LOCAL)
assert.equal(root.querySelector(".am-tab-bar"), null, "the local row keeps its single-session view")
setSelection("wt")
setEmpty(true)
assert.equal(root.querySelector(".am-tab-bar"), null, "nothing to act on without a session")
process.exit(0)

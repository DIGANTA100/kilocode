// kilocode_change - new file (CannonBolt AG-022): the agent's browser steps in the session, rendered.
import assert from "node:assert/strict"
import { Window } from "happy-dom"
import type { AssistantMessage, ToolPart } from "@kilocode/sdk/v2"

const window = new Window({ url: "http://localhost" })
Object.assign(globalThis, {
  window,
  document: window.document,
  navigator: window.navigator,
  Node: window.Node,
  Element: window.Element,
  HTMLElement: window.HTMLElement,
  HTMLAnchorElement: window.HTMLAnchorElement,
  HTMLButtonElement: window.HTMLButtonElement,
  HTMLDivElement: window.HTMLDivElement,
  HTMLPreElement: window.HTMLPreElement,
  SVGElement: window.SVGElement,
  MutationObserver: window.MutationObserver,
  ResizeObserver: window.ResizeObserver,
  CustomEvent: window.CustomEvent,
  Event: window.Event,
  MouseEvent: window.MouseEvent,
  requestAnimationFrame: window.requestAnimationFrame.bind(window),
  cancelAnimationFrame: window.cancelAnimationFrame.bind(window),
  getComputedStyle: window.getComputedStyle.bind(window),
})

const { render } = await import("solid-js/web")
const { Part } = await import("@kilocode/kilo-ui/message-part")
const { DialogProvider } = await import("@kilocode/kilo-ui/context/dialog")
const { MarkedProvider } = await import("@kilocode/kilo-ui/context/marked")
const { registerVscodeToolOverrides } = await import("../../webview-ui/src/components/chat/VscodeToolOverrides")
registerVscodeToolOverrides()

const url = "data:image/jpeg;base64,anBlZw=="
const message: AssistantMessage = {
  id: "assistant",
  sessionID: "session",
  role: "assistant",
  parentID: "prompt",
  modelID: "stub",
  providerID: "kilo",
  mode: "code",
  agent: "code",
  path: { cwd: "/test", root: "/test" },
  time: { created: 1, completed: 2 },
  cost: 0,
  tokens: { input: 0, output: 0, reasoning: 0, cache: { read: 0, write: 0 } },
}
const step = (tool: string, input: Record<string, unknown>): ToolPart => ({
  id: `part-${tool}`,
  sessionID: message.sessionID,
  messageID: message.id,
  type: "tool",
  callID: `call-${tool}`,
  tool,
  state: {
    status: "completed",
    input,
    output: "Page outline: Cart",
    metadata: { title: "Shop", url: "http://localhost:3000/" },
    title: "Shop",
    time: { start: 1, end: 2 },
    attachments: [
      { id: tool, sessionID: message.sessionID, messageID: message.id, type: "file", mime: "image/jpeg", url },
    ],
  },
})

const root = document.createElement("div")
document.body.append(root)
const dispose = render(
  () => (
    <DialogProvider>
      <MarkedProvider>
        <Part part={step("browser_open", { url: "http://localhost:3000/" })} message={message} />
        <Part part={step("browser_act", { action: "type", ref: "e4", text: "hello" })} message={message} />
      </MarkedProvider>
    </DialogProvider>
  ),
  root,
)

try {
  const text = root.textContent ?? ""
  assert.ok(!text.includes("browser_"), `the tool's own name is not shown: ${text}`)
  assert.ok(text.includes("Open · Shop"), text)
  assert.ok(text.includes('Type "hello" · Shop'), text)
  const images = root.querySelectorAll('img[data-slot="tool-read-image-img"]')
  assert.equal(images.length, 2, "each step's screenshot shows while its row is closed")
} finally {
  dispose()
  await window.happyDOM.cancelAsync()
  await window.happyDOM.close()
}

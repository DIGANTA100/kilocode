// kilocode_change - new file (CannonBolt SC-010): Enter approves a command only when no message is being typed
import assert from "node:assert/strict"
import { Window } from "happy-dom"
import type { PermissionRequest } from "../../webview-ui/src/types/messages"

const window = new Window()
Object.assign(globalThis, {
  window,
  document: window.document,
  Node: window.Node,
  Element: window.Element,
  HTMLElement: window.HTMLElement,
  SVGElement: window.SVGElement,
  customElements: window.customElements,
  Event: window.Event,
  MutationObserver: window.MutationObserver,
  getComputedStyle: window.getComputedStyle.bind(window),
  requestAnimationFrame: window.requestAnimationFrame.bind(window),
  cancelAnimationFrame: window.cancelAnimationFrame.bind(window),
})

const { render } = await import("solid-js/web")
const { SessionContext } = await import("../../webview-ui/src/context/session")
const { LanguageContext } = await import("../../webview-ui/src/context/language")
const { ConfigContext } = await import("../../webview-ui/src/context/config")
const { PermissionDock } = await import("../../webview-ui/src/components/chat/PermissionDock")

const language = { t: (key: string) => key }
const config = {
  config: () => ({ permission: {} }),
  globalConfig: () => ({ permission: {} }),
  mergedGlobalConfig: () => ({ permission: {} }),
  workspaceConfig: () => ({ permission: {} }),
  homeDir: () => "/home/me",
}
Object.defineProperty(document, "hasFocus", { value: () => true })

const decided: string[] = []
const request: PermissionRequest = {
  id: "permission-1",
  sessionID: "session-1",
  toolName: "bash",
  patterns: ["npm install left-pad"],
  always: ["npm install *"],
  args: { command: "npm install left-pad", risks: ["install"] },
}
const root = document.createElement("div")
const composer = document.createElement("textarea")
composer.className = "prompt-input"
document.body.append(root, composer)
render(
  () => (
    <SessionContext.Provider value={{ currentSessionID: () => request.sessionID } as never}>
      <LanguageContext.Provider value={language as never}>
        <ConfigContext.Provider value={config as never}>
          <PermissionDock request={request} responding={false} onDecide={(_, response) => decided.push(response)} />
        </ConfigContext.Provider>
      </LanguageContext.Provider>
    </SessionContext.Provider>
  ),
  root,
)
const dock = root.querySelector('[data-component="permission-shortcuts"]')
assert(dock)
Object.defineProperty(dock, "getClientRects", { value: () => [{ width: 800, height: 400 }] })

const enter = () => {
  const event = new window.KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true })
  composer.dispatchEvent(event as never)
  return event.defaultPrevented
}

composer.value = "wait, use pnpm instead"
assert.equal(enter(), false, "The card took the message's Enter")
assert.deepEqual(decided, [], "Typing a message approved the command")

composer.value = "  "
assert.equal(enter(), true)
assert.deepEqual(decided, ["once"], "Enter in an empty message box no longer approves")

await window.happyDOM.close()

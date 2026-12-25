// kilocode_change - new file (CannonBolt AG-025)
import assert from "node:assert/strict"
import { Window } from "happy-dom"
import type { Config } from "../../webview-ui/src/types/messages"

const window = new Window()
Object.assign(globalThis, {
  window,
  document: window.document,
  Node: window.Node,
  Element: window.Element,
  HTMLElement: window.HTMLElement,
  HTMLInputElement: window.HTMLInputElement,
  SVGElement: window.SVGElement,
  customElements: window.customElements,
  Event: window.Event,
  MutationObserver: window.MutationObserver,
  ResizeObserver: window.ResizeObserver,
  getComputedStyle: window.getComputedStyle.bind(window),
  requestAnimationFrame: window.requestAnimationFrame.bind(window),
  cancelAnimationFrame: window.cancelAnimationFrame.bind(window),
})

const { createSignal } = await import("solid-js")
const { render } = await import("solid-js/web")
const { LanguageContext } = await import("../../webview-ui/src/context/language")
const { ConfigContext } = await import("../../webview-ui/src/context/config")
const { default: AutoApproveTab } = await import("../../webview-ui/src/components/settings/AutoApproveTab")
const { dict } = await import("../../webview-ui/src/i18n/en")

const user: Config = { permission: { bash: { "*": "deny", "yarn lint": "allow" } } }
const own: Config = { permission: { bash: { "make *": "allow" } } }
const merged: Config = { permission: { bash: { "*": "deny", "yarn lint": "allow", "make *": "allow" } } }

const [bound, setBound] = createSignal(true)
const [draft, setDraft] = createSignal<Partial<Config>>({})
const writes: Array<[string, Partial<Config>]> = []
const config = {
  config: () => merged,
  globalConfig: () => user,
  mergedGlobalConfig: () => user,
  globalDraft: () => ({}),
  projectConfig: () => own,
  projectDraft: draft,
  projectBound: bound,
  workspaceConfig: () => own,
  settings: () => ({}),
  updateSetting: () => {},
  updateConfig: (patch: Partial<Config>) => writes.push(["merged", patch]),
  updateGlobalConfig: (patch: Partial<Config>) => writes.push(["all", patch]),
  updateProjectConfig: (patch: Partial<Config>) => {
    writes.push(["project", patch])
    setDraft(patch)
  },
}
const language = { t: (key: string) => (dict as Record<string, string>)[key] ?? key }

const root = document.createElement("div")
document.body.append(root)
const dispose = render(
  () => (
    <LanguageContext.Provider value={language as never}>
      <ConfigContext.Provider value={config as never}>
        <AutoApproveTab />
      </ConfigContext.Provider>
    </LanguageContext.Provider>
  ),
  root,
)

const text = () => root.textContent ?? ""
const button = (label: string, at = 0) => {
  const found = [...root.querySelectorAll("button")].filter((item) => item.textContent?.trim().endsWith(label))[at]
  assert(found, `Missing the button ${label}`)
  return found as unknown as HTMLButtonElement
}
const add = (pattern: string) => {
  button("Add command").click()
  const input = root.querySelector('input[placeholder="e.g. git *"]') as unknown as HTMLInputElement
  assert(input, "Missing the pattern field")
  input.value = pattern
  input.dispatchEvent(new window.Event("input", { bubbles: true }) as never)
  input.dispatchEvent(new window.KeyboardEvent("keydown", { key: "Enter", bubbles: true }) as never)
}

// The page says what no rule can change.
for (const kind of ["never", "asks", "rules"])
  assert(root.querySelector(`[data-kind="${kind}"] dd`)?.textContent, `Missing the explanation for ${kind}`)

// All projects: only the user's rules, and changes go only to the user's file, without the project's rules.
assert(text().includes("yarn lint"))
assert(!text().includes("make *"), "The page for all projects showed a project's rule")
add("npm test")
assert.deepEqual(writes.splice(0), [
  ["all", { permission: { bash: { "*": "deny", "yarn lint": "allow", "npm test": "allow" } } }],
])

// This project: only its own rules, with the level it takes from the user's rules.
button("This project").click()
assert.equal(button("This project").getAttribute("aria-pressed"), "true")
assert(text().includes("make *"))
assert(!text().includes("yarn lint"), "The project's page showed the user's rule as the project's")
assert(text().includes("Default (Deny)"), "The project's page didn't show the level it inherits")
assert(text().includes("A pattern you deny for all projects stays denied here."))
add("cargo test")
assert.deepEqual(writes.splice(0), [
  ["project", { permission: { bash: { "make *": "allow", "cargo test": "allow" } } }],
])
assert(text().includes("cargo test"), "An unsaved project rule isn't shown")

// Closing the project goes back to the rules for all projects.
setBound(false)
assert(button("This project").disabled)
assert(text().includes("yarn lint") && !text().includes("make *"))
add("ls")
assert.equal(writes.splice(0)[0][0], "all")

dispose()
await window.happyDOM.close()

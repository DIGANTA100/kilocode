// kilocode_change - new file (CannonBolt): the agent's Settings in half an editor
import { expect, it } from "bun:test"
import { readFileSync } from "node:fs"
import { join } from "node:path"
import { fixture } from "../fixtures/run"

const read = (file: string) => readFileSync(join(import.meta.dir, "../../webview-ui/src", file), "utf8")

it("a select whose current choice has an empty value names it", () => fixture("select-empty-value"), 90_000)

it("the sub-tabs and the agents' buttons wrap instead of being cut off", () => {
  const css = read("styles/settings.css")
  const tab = read("components/settings/AgentBehaviourTab.tsx")
  for (const name of ["settings-subtabs", "settings-list-header", "settings-list-header-actions"]) {
    expect(tab).toContain(`class="${name}"`)
    expect(css.split(`.${name} {`)[1]?.split("}")[0]).toContain("flex-wrap: wrap")
  }
})

it("a long path under a setting's name wraps instead of running under its control", () => {
  const css = read("styles/settings.css")
  const rule = css.split('[data-slot="settings-row-label-subtitle"] {')[1]?.split("}")[0]
  expect(rule).toContain("overflow-wrap: anywhere")
})

it("the agents' tags take their colours from variables that exist, so they read well in both themes", () => {
  const tab = read("components/settings/AgentBehaviourTab.tsx")
  const tag = (name: string) => tab.split(`<Show when={${name}()}>`)[1]!.split("</Show>")[0]!
  expect(tag("deprecated")).toContain('color: "var(--text-warning)"')
  expect(tag("disabled")).toContain('color: "var(--vscode-errorForeground)"')
  // Their text colour was a variable that nothing defines, so its fixed fallback always showed.
  expect(tab).not.toMatch(/foreground-text|errorForeground-foreground/i)
})

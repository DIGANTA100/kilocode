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

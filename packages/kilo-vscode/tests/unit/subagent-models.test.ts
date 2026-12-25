// kilocode_change - new file (CannonBolt AG-029): a sub-agent's model can be chosen, and its usage is shown.
import { expect, it } from "bun:test"
import { subagentTitle } from "../../webview-ui/src/context/model-usage"
import { fixture } from "../fixtures/run"

it(
  "lists sub-agents in Settings > Models, and each sub-agent in the usage detail",
  () => fixture("subagent-models"),
  60_000,
)

it("shows a sub-agent's title without the agent's name the engine adds", () => {
  expect(subagentTitle("Find the parser (@explore subagent)")).toBe("Find the parser")
  expect(subagentTitle("Fix (a) and (b) (@general subagent)")).toBe("Fix (a) and (b)")
  expect(subagentTitle("Renamed by the user")).toBe("Renamed by the user")
  expect(subagentTitle(" (@explore subagent)")).toBe(" (@explore subagent)")
})

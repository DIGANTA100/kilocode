import { dict as autocompleteDict } from "./autocomplete/uk"
import { dict as attentionDict } from "./attention/uk"
import { dict as mcpDict } from "./mcp/uk"
import { dict as terminalDict } from "./terminal/uk" // kilocode_change - CannonBolt ED-024

export { autocompleteDict }

export const dict = {
  ...autocompleteDict,
  ...attentionDict,
  ...mcpDict,
  ...terminalDict, // kilocode_change - CannonBolt ED-024
} as const

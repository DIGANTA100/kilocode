import { dict as autocompleteDict } from "./autocomplete/da"
import { dict as attentionDict } from "./attention/da"
import { dict as mcpDict } from "./mcp/da"
import { dict as terminalDict } from "./terminal/da" // kilocode_change - CannonBolt ED-024

export { autocompleteDict }

export const dict = {
  ...autocompleteDict,
  ...attentionDict,
  ...mcpDict,
  ...terminalDict, // kilocode_change - CannonBolt ED-024
} as const

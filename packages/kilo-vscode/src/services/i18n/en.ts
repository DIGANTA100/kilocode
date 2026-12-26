import { dict as autocompleteDict } from "./autocomplete/en"
import { dict as attentionDict } from "./attention/en"
import { dict as mcpDict } from "./mcp/en"
import { dict as terminalDict } from "./terminal/en" // kilocode_change - CannonBolt ED-024

export { autocompleteDict }

export const dict = {
  ...autocompleteDict,
  ...attentionDict,
  ...mcpDict,
  ...terminalDict, // kilocode_change - CannonBolt ED-024
} as const

import { dict as autocompleteDict } from "./autocomplete/no"
import { dict as attentionDict } from "./attention/no"
import { dict as mcpDict } from "./mcp/no"
import { dict as terminalDict } from "./terminal/no" // kilocode_change - CannonBolt ED-024

export { autocompleteDict }

export const dict = {
  ...autocompleteDict,
  ...attentionDict,
  ...mcpDict,
  ...terminalDict, // kilocode_change - CannonBolt ED-024
} as const

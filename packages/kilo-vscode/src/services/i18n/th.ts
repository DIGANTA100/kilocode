import { dict as autocompleteDict } from "./autocomplete/th"
import { dict as attentionDict } from "./attention/th"
import { dict as mcpDict } from "./mcp/th"
import { dict as terminalDict } from "./terminal/th" // kilocode_change - CannonBolt ED-024

export { autocompleteDict }

export const dict = {
  ...autocompleteDict,
  ...attentionDict,
  ...mcpDict,
  ...terminalDict, // kilocode_change - CannonBolt ED-024
} as const

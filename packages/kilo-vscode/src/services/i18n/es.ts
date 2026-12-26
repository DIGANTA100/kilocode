import { dict as autocompleteDict } from "./autocomplete/es"
import { dict as attentionDict } from "./attention/es"
import { dict as mcpDict } from "./mcp/es"
import { dict as terminalDict } from "./terminal/es" // kilocode_change - CannonBolt ED-024

export { autocompleteDict }

export const dict = {
  ...autocompleteDict,
  ...attentionDict,
  ...mcpDict,
  ...terminalDict, // kilocode_change - CannonBolt ED-024
} as const

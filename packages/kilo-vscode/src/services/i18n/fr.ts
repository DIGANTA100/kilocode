import { dict as autocompleteDict } from "./autocomplete/fr"
import { dict as attentionDict } from "./attention/fr"
import { dict as mcpDict } from "./mcp/fr"
import { dict as terminalDict } from "./terminal/fr" // kilocode_change - CannonBolt ED-024

export { autocompleteDict }

export const dict = {
  ...autocompleteDict,
  ...attentionDict,
  ...mcpDict,
  ...terminalDict, // kilocode_change - CannonBolt ED-024
} as const

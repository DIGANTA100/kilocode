import { dict as autocompleteDict } from "./autocomplete/nl"
import { dict as attentionDict } from "./attention/nl"
import { dict as mcpDict } from "./mcp/nl"
import { dict as terminalDict } from "./terminal/nl" // kilocode_change - CannonBolt ED-024

export { autocompleteDict }

export const dict = {
  ...autocompleteDict,
  ...attentionDict,
  ...mcpDict,
  ...terminalDict, // kilocode_change - CannonBolt ED-024
} as const

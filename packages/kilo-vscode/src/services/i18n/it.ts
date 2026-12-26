import { dict as autocompleteDict } from "./autocomplete/it"
import { dict as attentionDict } from "./attention/it"
import { dict as mcpDict } from "./mcp/it"
import { dict as terminalDict } from "./terminal/it" // kilocode_change - CannonBolt ED-024

export { autocompleteDict }

export const dict = {
  ...autocompleteDict,
  ...attentionDict,
  ...mcpDict,
  ...terminalDict, // kilocode_change - CannonBolt ED-024
} as const

import { dict as autocompleteDict } from "./autocomplete/bs"
import { dict as attentionDict } from "./attention/bs"
import { dict as mcpDict } from "./mcp/bs"
import { dict as terminalDict } from "./terminal/bs" // kilocode_change - CannonBolt ED-024

export { autocompleteDict }

export const dict = {
  ...autocompleteDict,
  ...attentionDict,
  ...mcpDict,
  ...terminalDict, // kilocode_change - CannonBolt ED-024
} as const

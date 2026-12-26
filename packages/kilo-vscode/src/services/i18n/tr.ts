import { dict as autocompleteDict } from "./autocomplete/tr"
import { dict as attentionDict } from "./attention/tr"
import { dict as mcpDict } from "./mcp/tr"
import { dict as terminalDict } from "./terminal/tr" // kilocode_change - CannonBolt ED-024

export { autocompleteDict }

export const dict = {
  ...autocompleteDict,
  ...attentionDict,
  ...mcpDict,
  ...terminalDict, // kilocode_change - CannonBolt ED-024
} as const

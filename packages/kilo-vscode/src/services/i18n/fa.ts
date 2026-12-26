import { dict as autocompleteDict } from "./autocomplete/fa"
import { dict as attentionDict } from "./attention/fa"
import { dict as mcpDict } from "./mcp/fa"
import { dict as terminalDict } from "./terminal/fa" // kilocode_change - CannonBolt ED-024

export { autocompleteDict }

export const dict = {
  ...autocompleteDict,
  ...attentionDict,
  ...mcpDict,
  ...terminalDict, // kilocode_change - CannonBolt ED-024
} as const

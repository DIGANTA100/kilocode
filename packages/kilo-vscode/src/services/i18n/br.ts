import { dict as autocompleteDict } from "./autocomplete/br"
import { dict as attentionDict } from "./attention/br"
import { dict as mcpDict } from "./mcp/br"
import { dict as terminalDict } from "./terminal/br" // kilocode_change - CannonBolt ED-024

export { autocompleteDict }

export const dict = {
  ...autocompleteDict,
  ...attentionDict,
  ...mcpDict,
  ...terminalDict, // kilocode_change - CannonBolt ED-024
} as const

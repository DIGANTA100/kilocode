import { dict as autocompleteDict } from "./autocomplete/pl"
import { dict as attentionDict } from "./attention/pl"
import { dict as mcpDict } from "./mcp/pl"
import { dict as terminalDict } from "./terminal/pl" // kilocode_change - CannonBolt ED-024

export { autocompleteDict }

export const dict = {
  ...autocompleteDict,
  ...attentionDict,
  ...mcpDict,
  ...terminalDict, // kilocode_change - CannonBolt ED-024
} as const

import { dict as autocompleteDict } from "./autocomplete/ar"
import { dict as attentionDict } from "./attention/ar"
import { dict as mcpDict } from "./mcp/ar"
import { dict as terminalDict } from "./terminal/ar" // kilocode_change - CannonBolt ED-024

export { autocompleteDict }

export const dict = {
  ...autocompleteDict,
  ...attentionDict,
  ...mcpDict,
  ...terminalDict, // kilocode_change - CannonBolt ED-024
} as const

import { dict as autocompleteDict } from "./autocomplete/ru"
import { dict as attentionDict } from "./attention/ru"
import { dict as mcpDict } from "./mcp/ru"
import { dict as terminalDict } from "./terminal/ru" // kilocode_change - CannonBolt ED-024

export { autocompleteDict }

export const dict = {
  ...autocompleteDict,
  ...attentionDict,
  ...mcpDict,
  ...terminalDict, // kilocode_change - CannonBolt ED-024
} as const

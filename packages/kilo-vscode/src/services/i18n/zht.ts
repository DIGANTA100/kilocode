import { dict as autocompleteDict } from "./autocomplete/zht"
import { dict as attentionDict } from "./attention/zht"
import { dict as mcpDict } from "./mcp/zht"
import { dict as terminalDict } from "./terminal/zht" // kilocode_change - CannonBolt ED-024

export { autocompleteDict }

export const dict = {
  ...autocompleteDict,
  ...attentionDict,
  ...mcpDict,
  ...terminalDict, // kilocode_change - CannonBolt ED-024
} as const

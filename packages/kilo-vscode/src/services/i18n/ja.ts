import { dict as autocompleteDict } from "./autocomplete/ja"
import { dict as attentionDict } from "./attention/ja"
import { dict as mcpDict } from "./mcp/ja"
import { dict as terminalDict } from "./terminal/ja" // kilocode_change - CannonBolt ED-024

export { autocompleteDict }

export const dict = {
  ...autocompleteDict,
  ...attentionDict,
  ...mcpDict,
  ...terminalDict, // kilocode_change - CannonBolt ED-024
} as const

import { dict as autocompleteDict } from "./autocomplete/zh"
import { dict as attentionDict } from "./attention/zh"
import { dict as mcpDict } from "./mcp/zh"
import { dict as terminalDict } from "./terminal/zh" // kilocode_change - CannonBolt ED-024

export { autocompleteDict }

export const dict = {
  ...autocompleteDict,
  ...attentionDict,
  ...mcpDict,
  ...terminalDict, // kilocode_change - CannonBolt ED-024
} as const

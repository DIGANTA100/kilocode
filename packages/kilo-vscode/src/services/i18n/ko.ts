import { dict as autocompleteDict } from "./autocomplete/ko"
import { dict as attentionDict } from "./attention/ko"
import { dict as mcpDict } from "./mcp/ko"
import { dict as terminalDict } from "./terminal/ko" // kilocode_change - CannonBolt ED-024

export { autocompleteDict }

export const dict = {
  ...autocompleteDict,
  ...attentionDict,
  ...mcpDict,
  ...terminalDict, // kilocode_change - CannonBolt ED-024
} as const

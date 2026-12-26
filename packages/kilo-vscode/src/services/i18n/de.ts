import { dict as autocompleteDict } from "./autocomplete/de"
import { dict as attentionDict } from "./attention/de"
import { dict as mcpDict } from "./mcp/de"
import { dict as terminalDict } from "./terminal/de" // kilocode_change - CannonBolt ED-024

export { autocompleteDict }

export const dict = {
  ...autocompleteDict,
  ...attentionDict,
  ...mcpDict,
  ...terminalDict, // kilocode_change - CannonBolt ED-024
} as const

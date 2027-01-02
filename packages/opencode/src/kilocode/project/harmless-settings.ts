// kilocode_change - new file (CannonBolt): which settings a running agent may finish its work without
//
// The engine asks before it starts projects again (keep-running.ts), and the Settings page before it warns
// that a save interrupts running agents. The page's bundle imports this file, so it imports nothing.

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value)

const within = (value: object, allowed: Set<string>) => Object.keys(value).every((key) => allowed.has(key))

/**
 * Settings an agent may finish its work without. Everything else stops it at once, above all what limits
 * an agent or decides where data goes: permissions, the sandbox, tools, privacy, providers.
 */
const SETTINGS = new Set([
  "model",
  "small_model",
  "subagent_model",
  "subagent_variant",
  "subagent_variant_overrides",
  "memory_model",
  "default_agent",
  "username",
  "instructions",
  "skills",
  "command",
  "compaction",
  "tool_output",
  "commit_message",
  "formatter",
  "lsp",
  "console",
  "auto_collapse_reasoning",
  "reasoning_display",
  "terminal_command_display",
  "code_edit_display",
  "mcp_tool_display",
])

/** The same within one agent mode: not its permissions, its tools or whether it exists. */
const MODE = new Set(["model", "variant", "temperature", "top_p", "prompt", "description", "color"])

/** Whether agents at work may keep the settings from `before` until they are done. */
export function harmless(patch: object, before: object): boolean {
  return Object.entries(patch).every(([key, value]) => {
    if (SETTINGS.has(key)) return true
    if (key === "agent")
      return isRecord(value) && Object.values(value).every((mode) => isRecord(mode) && within(mode, MODE))
    // A server that is added; one that is changed or removed may have to go at once.
    if (key === "mcp") {
      const known = (before as { mcp?: unknown }).mcp
      return isRecord(value) && Object.keys(value).every((id) => !isRecord(known) || !(id in known))
    }
    return false
  })
}

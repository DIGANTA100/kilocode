// kilocode_change - new file (CannonBolt AG-012): adding an MCP server from the MCP Servers subtab.
import type { McpConfig } from "../../types/messages"

export type McpTransport = "local" | "remote"

export interface McpAddFields {
  name: string
  transport: McpTransport
  /** A local server's program, such as npx. */
  command: string
  /** A local server's arguments, one per line, as in the edit view. */
  args: string
  /** A remote server's address. */
  url: string
}

export interface McpAddErrors {
  name?: "required" | "invalid" | "taken"
  command?: "required"
  url?: "invalid"
}

// Server names become part of the agent's tool names, so keep them to safe characters.
const NAME = /^[A-Za-z0-9_-]+$/

function httpUrl(value: string): boolean {
  try {
    const url = new URL(value)
    return url.protocol === "http:" || url.protocol === "https:"
  } catch {
    return false
  }
}

export function validateMcpAdd(fields: McpAddFields, existing: string[]): McpAddErrors {
  const errors: McpAddErrors = {}
  const name = fields.name.trim()
  if (!name) errors.name = "required"
  else if (!NAME.test(name)) errors.name = "invalid"
  else if (existing.some((item) => item.toLowerCase() === name.toLowerCase())) errors.name = "taken"
  if (fields.transport === "local" && !fields.command.trim()) errors.command = "required"
  if (fields.transport === "remote" && !httpUrl(fields.url.trim())) errors.url = "invalid"
  return errors
}

/** The config entry for a new server, in the shape the engine reads (see ConfigMCPV1). */
export function mcpAddConfig(fields: McpAddFields): McpConfig {
  if (fields.transport === "remote") return { type: "remote", url: fields.url.trim(), enabled: true }
  const args = fields.args
    .split(/\r?\n/)
    .map((line) => line.replace(/\r$/, ""))
    .filter((line) => line.trim() !== "")
  return { type: "local", command: [fields.command.trim(), ...args], enabled: true }
}

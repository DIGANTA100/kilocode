// kilocode_change - new file (CannonBolt AG-012): adding an MCP server from the MCP Servers subtab.
import { describe, expect, it } from "bun:test"
import { mcpAddConfig, validateMcpAdd, type McpAddFields } from "../../webview-ui/src/components/settings/mcp-add"

const local = (over: Partial<McpAddFields> = {}): McpAddFields => ({
  name: "files",
  transport: "local",
  command: "npx",
  args: "-y\n@modelcontextprotocol/server-filesystem\n/tmp",
  url: "",
  ...over,
})
const remote = (over: Partial<McpAddFields> = {}): McpAddFields => ({
  name: "docs",
  transport: "remote",
  command: "",
  args: "",
  url: "https://example.com/mcp",
  ...over,
})

describe("validateMcpAdd", () => {
  it("accepts a local and a remote server", () => {
    expect(validateMcpAdd(local(), [])).toEqual({})
    expect(validateMcpAdd(remote(), [])).toEqual({})
    expect(validateMcpAdd(remote({ url: "http://localhost:3000/sse" }), [])).toEqual({})
  })

  it("needs a name made of letters, digits, - and _", () => {
    expect(validateMcpAdd(local({ name: "" }), [])).toEqual({ name: "required" })
    expect(validateMcpAdd(local({ name: "   " }), [])).toEqual({ name: "required" })
    expect(validateMcpAdd(local({ name: "my server" }), [])).toEqual({ name: "invalid" })
    expect(validateMcpAdd(local({ name: "a.b" }), [])).toEqual({ name: "invalid" })
    expect(validateMcpAdd(local({ name: "git-hub_2" }), [])).toEqual({})
  })

  it("refuses a name already in use, in any case", () => {
    expect(validateMcpAdd(local({ name: "files" }), ["files"])).toEqual({ name: "taken" })
    expect(validateMcpAdd(local({ name: "Files" }), ["files"])).toEqual({ name: "taken" })
  })

  it("needs a command for a local server, and only that", () => {
    expect(validateMcpAdd(local({ command: " " }), [])).toEqual({ command: "required" })
    expect(validateMcpAdd(local({ url: "not a url" }), [])).toEqual({})
  })

  it("needs an http or https URL for a remote server, and only that", () => {
    expect(validateMcpAdd(remote({ url: "" }), [])).toEqual({ url: "invalid" })
    expect(validateMcpAdd(remote({ url: "example.com/mcp" }), [])).toEqual({ url: "invalid" })
    expect(validateMcpAdd(remote({ url: "file:///etc/passwd" }), [])).toEqual({ url: "invalid" })
    expect(validateMcpAdd(remote({ command: "" }), [])).toEqual({})
  })

  it("reports every problem at once", () => {
    expect(validateMcpAdd(remote({ name: "x y", url: "" }), [])).toEqual({ name: "invalid", url: "invalid" })
  })
})

describe("mcpAddConfig", () => {
  it("writes a local server as the engine's config expects: one command array", () => {
    expect(mcpAddConfig(local())).toEqual({
      type: "local",
      command: ["npx", "-y", "@modelcontextprotocol/server-filesystem", "/tmp"],
      enabled: true,
    })
  })

  it("keeps an argument's spaces, and drops empty lines and Windows line ends", () => {
    expect(mcpAddConfig(local({ command: " node ", args: "C:\\My Tools\\server.js\r\n\r\n--port 3\r\n" }))).toEqual({
      type: "local",
      command: ["node", "C:\\My Tools\\server.js", "--port 3"],
      enabled: true,
    })
  })

  it("writes a remote server with its URL only", () => {
    expect(mcpAddConfig(remote({ url: " https://example.com/mcp " }))).toEqual({
      type: "remote",
      url: "https://example.com/mcp",
      enabled: true,
    })
  })
})

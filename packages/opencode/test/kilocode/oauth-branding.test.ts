import { describe, expect, test } from "bun:test"
import path from "path"
import { McpOAuthProvider } from "@/mcp/oauth-provider"
import { KiloOauthCallbackPage } from "@opencode-ai/core/kilocode/oauth/page"

const root = path.join(__dirname, "..", "..")

describe("CannonBolt OAuth branding", () => {
  test("Codex OAuth browser flow uses CannonBolt branding", async () => {
    const src = await Bun.file(path.join(root, "src", "plugin", "openai", "codex.ts")).text()

    expect(src).toContain('originator: "kilo"')
    expect(src).toContain('"User-Agent": `kilo/${InstallationVersion}`')
    expect(src).toContain("return to CannonBolt")
    expect(src).not.toContain('originator: "opencode"')
    expect(src).not.toContain("return to OpenCode")
  })

  test("core OAuth browser flow uses CannonBolt branding", async () => {
    const src = await Bun.file(path.join(root, "..", "core", "src", "plugin", "provider", "openai.ts")).text()
    const pages = [
      KiloOauthCallbackPage.success({ provider: "ChatGPT" }),
      KiloOauthCallbackPage.error("Denied", { provider: "ChatGPT" }),
    ]

    expect(src).toContain('originator: "kilo"')
    expect(src).toContain('"User-Agent": `kilo/${InstallationVersion}`')
    expect(src).toContain("KiloOauthCallbackPage")
    expect(src).not.toContain('originator: "opencode"')
    for (const page of pages) {
      expect(page).toContain("· CannonBolt</title>")
      expect(page).toContain('aria-label="CannonBolt"')
      expect(page).not.toMatch(/Kilo|OpenCode/)
      expect(page).not.toContain('viewBox="0 0 234 42"')
    }
  })

  test("MCP OAuth callback page uses CannonBolt branding", async () => {
    const src = await Bun.file(path.join(root, "src", "mcp", "oauth-callback.ts")).text()

    expect(src).toContain("return to CannonBolt")
    expect(src).not.toContain("return to OpenCode")
  })

  // The server shows this name when it asks the user to let the agent in.
  test("registers with MCP servers as CannonBolt", () => {
    const provider = new McpOAuthProvider(
      "docs",
      "https://mcp.test",
      {},
      { onRedirect: () => {} },
      {} as ConstructorParameters<typeof McpOAuthProvider>[4],
    )
    expect(provider.clientMetadata.client_name).toBe("CannonBolt")
    expect(JSON.stringify(provider.clientMetadata)).not.toMatch(/kilo/i)
  })
})

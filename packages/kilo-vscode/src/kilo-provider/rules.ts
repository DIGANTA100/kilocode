// kilocode_change - new file (CannonBolt AG-013): the rule files the agent loads, for Settings → Agent
// Behaviour → Rules. The engine says which files it reads (GET /config/rules, "loaded"); a click opens one.
import * as vscode from "vscode"
import type { KiloClient } from "@kilocode/sdk/v2/client"

export type RuleFile = { path: string; scope: "project" | "global" }

export type KiloProviderRulesInput = {
  client(): KiloClient | undefined
  /** The project the settings are for, or undefined when there is none. */
  dir(): string | undefined
  post(message: unknown): void
}

export class KiloProviderRules {
  // The files the engine last reported. Only these open: the webview cannot name another path.
  private known = new Set<string>()

  constructor(private readonly input: KiloProviderRulesInput) {}

  async handle(message: Record<string, unknown>): Promise<boolean> {
    if (message.type === "requestRules") {
      await this.fetch()
      return true
    }
    if (message.type === "openRuleFile") {
      await this.open(message.path)
      return true
    }
    return false
  }

  async fetch(): Promise<RuleFile[]> {
    const client = this.input.client()
    const directory = this.input.dir()
    if (!client || !directory) {
      this.known = new Set()
      this.input.post({ type: "rulesLoaded", loaded: [] })
      return []
    }
    try {
      const { data } = await client.config.rules({ directory }, { throwOnError: true })
      const loaded: RuleFile[] = (data.loaded ?? []).map((item) => ({ path: item.path, scope: item.scope }))
      this.known = new Set(loaded.map((item) => item.path))
      this.input.post({ type: "rulesLoaded", loaded })
      return loaded
    } catch (err) {
      this.known = new Set()
      this.input.post({ type: "rulesLoaded", loaded: [], error: err instanceof Error ? err.message : String(err) })
      return []
    }
  }

  async open(value: unknown): Promise<boolean> {
    if (typeof value !== "string" || !this.known.has(value)) return false
    const doc = await vscode.workspace.openTextDocument(vscode.Uri.file(value))
    await vscode.window.showTextDocument(doc, { preview: false })
    return true
  }
}

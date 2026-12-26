import * as vscode from "vscode"
import type { IndexingDestinations } from "@kilocode/kilo-indexing/destination-types"
import type { IndexingProject } from "../indexing-consent"

export function buildIndexingSettingsMessage(
  consent = false,
  projects: IndexingProject[] = [],
  projectId?: string,
  agreed: string[] = [],
) {
  const config = vscode.workspace.getConfiguration("cannonbolt.agent.indexing")
  return {
    type: "indexingSettingsLoaded" as const,
    settings: {
      showButtonWhenDisabled: config.get<boolean>("showButtonWhenDisabled", true),
      consent,
      agreed,
      projects,
      projectId,
    },
  }
}

export function watchIndexingConfig(post: () => void): vscode.Disposable {
  return vscode.workspace.onDidChangeConfiguration((event) => {
    if (event.affectsConfiguration("cannonbolt.agent.indexing")) {
      post()
    }
  })
}

/** Where the engine would send the project's code with the saved settings (CannonBolt AG-014). */
export async function fetchIndexingDestinations(
  dir: string,
  server: { baseUrl: string; password: string },
): Promise<IndexingDestinations> {
  const auth = Buffer.from(`kilo:${server.password}`).toString("base64")
  const res = await fetch(`${server.baseUrl}/indexing/destinations`, {
    headers: { Authorization: `Basic ${auth}`, "x-kilo-directory": encodeURIComponent(dir) },
  })
  if (!res.ok) throw new Error(`HTTP ${res.status}`)
  return (await res.json()) as IndexingDestinations
}

/** The addresses a webview message says the user agreed to. */
export function agreedAddresses(value: unknown): string[] {
  if (!Array.isArray(value)) return []
  return value.filter((item): item is string => typeof item === "string")
}

export function validIndexingSetting(key: string, value: unknown) {
  return key === "showButtonWhenDisabled" && typeof value === "boolean"
}

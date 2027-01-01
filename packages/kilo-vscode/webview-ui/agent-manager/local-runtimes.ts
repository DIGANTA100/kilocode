// kilocode_change - new file (CannonBolt PV-020): what Providers says about the local runtimes on this PC

import { tokenCount } from "../../src/shared/gateway-picker"

/** A model as a local runtime describes it (Gateway-Lite's /admin/local/detect and provider lists). */
export type LocalModel = { id: string; name?: string; sizeBytes?: number; contextTokens?: number }

export type LocalRuntime = {
  providerId: string
  name: string
  baseUrl: string
  models: LocalModel[]
  foundBy: Array<"port" | "process">
  connected: boolean
}

export type LocalDetection = { runtimes: LocalRuntime[]; notAnswering: Array<{ providerId: string; name: string }> }

/** A size on disk: "4.7 GB", "274 MB". */
export function formatSize(bytes: number | undefined): string | undefined {
  if (!bytes || !Number.isFinite(bytes) || bytes <= 0) return undefined
  if (bytes >= 1e9) return `${(bytes / 1e9).toFixed(1)} GB`
  if (bytes >= 1e6) return `${Math.round(bytes / 1e6)} MB`
  return `${Math.max(1, Math.round(bytes / 1e3))} KB`
}

/** A context window: "128K context" for 131072 tokens, "4K context" for 4096, "100K context" for 100000. */
export function formatContext(tokens: number | undefined): string | undefined {
  if (!tokens || !Number.isFinite(tokens) || tokens <= 0) return undefined
  if (tokens < 1000) return `${tokens} context`
  return `${tokenCount(tokens)} context` // kilocode_change - as the model picker says it
}

/** What is known about a local model, for its card: "4.7 GB · 16K context". */
export function modelFacts(model: LocalModel): string | undefined {
  const facts = [formatSize(model.sizeBytes), formatContext(model.contextTokens)].filter(Boolean)
  return facts.length ? facts.join(" · ") : undefined
}

/** Where and how a runtime was found: "port 11434", "its process, on port 5005". */
export function foundText(runtime: Pick<LocalRuntime, "baseUrl" | "foundBy">): string {
  const port = (() => {
    try {
      return new URL(runtime.baseUrl).port
    } catch {
      return ""
    }
  })()
  const where = port ? `port ${port}` : runtime.baseUrl
  return runtime.foundBy.includes("port") ? `Found on ${where}` : `Found by its process, on ${where}`
}

/** The line under a runtime's name: how many models, and where it was found. */
export function runtimeSummary(runtime: LocalRuntime): string {
  const count = runtime.models.length
  const models = count ? `${count} model${count === 1 ? "" : "s"}` : "No model loaded"
  return `${models} · ${foundText(runtime)}`
}

/** For a runtime whose process runs but whose server does not answer. */
export function notAnsweringText(name: string): string {
  return `${name} is running, but its server doesn't answer. Start its server with a model loaded, then look again.`
}

/** What the section says when nothing was found. */
export const NOTHING_FOUND =
  "No local runtime is running. Start Ollama, LM Studio, llama.cpp, Jan or vLLM, then look again."

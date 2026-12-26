// kilocode_change - new file (CannonBolt AG-014): where indexing sends a project's code, for the consent screen.
import { resolveKiloGatewayBaseUrl } from "@kilocode/kilo-gateway"
import type { IndexingConfigInput } from "./indexing/config-manager"
import type { IndexingDestinations, IndexingReach } from "./destination-types"
import { DEFAULT_VECTOR_STORE } from "./indexing/constants"
import type { EmbedderProvider } from "./indexing/interfaces/manager"
import { getDefaultModelId } from "./indexing/model-registry"

export type * from "./destination-types"

const names: Record<EmbedderProvider, string> = {
  kilo: "Kilo",
  openai: "OpenAI",
  ollama: "Ollama",
  "openai-compatible": "OpenAI-Compatible",
  gemini: "Gemini",
  mistral: "Mistral",
  "vercel-ai-gateway": "Vercel AI Gateway",
  bedrock: "AWS Bedrock",
  openrouter: "OpenRouter",
  voyage: "Voyage",
}

function address(input: IndexingConfigInput, env: Record<string, string | undefined>): string {
  const provider = input.embedderProvider
  if (provider === "ollama") return input.ollamaBaseUrl || "http://localhost:11434"
  if (provider === "openai-compatible") return input.openAiCompatibleBaseUrl ?? ""
  // The OpenAI SDK reads this variable itself.
  if (provider === "openai") return env["OPENAI_BASE_URL"]?.trim() || "https://api.openai.com"
  if (provider === "kilo") return resolveKiloGatewayBaseUrl({ baseURL: input.kiloBaseUrl, token: input.kiloApiKey })
  if (provider === "gemini") return "https://generativelanguage.googleapis.com"
  if (provider === "mistral") return "https://api.mistral.ai"
  if (provider === "vercel-ai-gateway") return "https://ai-gateway.vercel.sh"
  if (provider === "openrouter") return "https://openrouter.ai"
  if (provider === "voyage") return "https://api.voyageai.com"
  return `https://bedrock-runtime.${input.bedrockRegion ?? "us-east-1"}.amazonaws.com`
}

function parse(raw: string): URL | undefined {
  const text = raw.trim()
  // "localhost:6333" parses as a URL whose scheme is "localhost:".
  const url = /^https?:\/\//i.test(text) ? text : `http://${text}`
  return URL.canParse(url) ? new URL(url) : undefined
}

function loopback(host: string): boolean {
  return host === "localhost" || host.endsWith(".localhost") || host === "[::1]" || /^127(\.\d+){3}$/.test(host)
}

function locate(raw: string, relay = false): { reach: IndexingReach; place: string; origin: string } {
  const url = parse(raw)
  // An address nobody can read is never called local.
  if (!url) return { reach: "away", place: "?", origin: "?" }
  const reach = loopback(url.hostname) ? (relay ? "server" : "here") : "away"
  return { reach, place: url.host, origin: url.origin }
}

/** Where the pieces of code go to be turned into vectors, and where the index is kept. */
export function indexingDestinations(
  input: IndexingConfigInput,
  folder: string,
  env: Record<string, string | undefined> = process.env,
): IndexingDestinations {
  const provider = input.embedderProvider
  const relay = provider === "openai-compatible" || provider === "openai"
  const embeddings = locate(address(input, env), relay)
  const model = input.modelId ?? getDefaultModelId(provider)
  const qdrant =
    (input.vectorStoreProvider ?? DEFAULT_VECTOR_STORE) === "qdrant"
      ? locate(input.qdrantUrl || "http://localhost:6333")
      : undefined
  const agree = [embeddings, qdrant].flatMap((item) => (item && item.reach !== "here" ? [item.origin] : []))

  return {
    embeddings: {
      name: names[provider],
      reach: embeddings.reach,
      place: embeddings.place,
      ...(model ? { model } : {}),
    },
    store: qdrant
      ? { name: "Qdrant", reach: qdrant.reach, place: qdrant.place }
      : { name: "LanceDB", reach: "here", place: input.lancedbVectorStoreDirectory ?? folder },
    agree: [...new Set(agree)],
  }
}

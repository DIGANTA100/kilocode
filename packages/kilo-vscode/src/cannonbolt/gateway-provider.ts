// kilocode_change - new file (CannonBolt AG-006): the agent's Gateway-Lite provider.
//
// CannonBolt routes the agent's models through Gateway-Lite on this computer. This module writes
// the "cannonbolt" provider into the agent's global config, registers models the user enables
// later, and relays Control Center requests. KiloProvider.ts only calls it through small hooks,
// so its diff against upstream Kilo stays small. Nothing here imports vscode: the host supplies
// the settings and commands, which keeps it testable with bun.
import type { KiloClient } from "@kilocode/sdk/v2/client"
import { fetchSnapshot } from "../kilo-provider/config-snapshot"
import { DEFAULT_OPTION } from "../shared/gateway-picker"
import { GATEWAY_ROUTE_NAME } from "../shared/provider-model"
import { fetchGatewayKey, gatewayAuthHeaders, GATEWAY_KEY_REF } from "./gateway-key"

export const DEFAULT_GATEWAY_BASE_URL = "http://127.0.0.1:20128/v1"
export const GATEWAY_PROVIDER_ID = "cannonbolt"
const GATEWAY_PROVIDER_NAME = "CannonBolt Gateway-Lite"
/** The name of the old anonymous fallback that pointed the "kilo" provider at Gateway-Lite. */
const LEGACY_KILO_ROUTE_NAME = GATEWAY_ROUTE_NAME
const PROVIDER_SDK = "@ai-sdk/openai-compatible"
/** The core extension's command that answers Control Center requests. */
export const PROVIDERS_REQUEST_COMMAND = "cannonbolt.providers.request"

type GatewayModel = {
  name: string
  tool_call?: boolean
  reasoning?: boolean
  variants?: Record<string, { reasoningEffort: string }>
  limit?: { context: number; input?: number; output: number }
  attachment?: boolean
  modalities?: { input: Array<"text" | "image"> }
}
type GatewayModels = Record<string, GatewayModel>
type ListedModel = {
  id?: string
  name?: string
  reasoning_efforts?: unknown
  context_length?: unknown
  max_input_tokens?: unknown
  max_output_tokens?: unknown
  vision?: unknown
}
/**
 * `auto_max`: what the agent's default model takes (AG-026). It is not a listed model, so pickers don't show it.
 * `strict`: whether Gateway-Lite takes only an exact model now (IQ-018).
 */
type ModelList = { data?: Array<ListedModel>; auto_max?: Pick<ListedModel, "vision">; strict?: unknown }
type GatewayClient = Pick<KiloClient, "global" | "config" | "kilo" | "experimental">
type SnapshotSettings = Parameters<typeof fetchSnapshot>[2]

/** What the editor supplies: the gateway setting and a way to run commands. */
export interface GatewayHost {
  /** The configured Gateway-Lite base URL (cannonbolt.gateway.baseUrl). */
  baseUrl(): string
  runCommand<T = unknown>(command: string, ...args: unknown[]): PromiseLike<T>
  /** Calls the listener when cannonbolt.gateway.baseUrl may have changed (AG-007). */
  onBaseUrlChange?(listener: () => void): { dispose(): void }
  fetch?: typeof fetch
}

const trimSlash = (url: string) => url.replace(/\/$/, "")

/**
 * IQ-005: a model's reasoning efforts, as Gateway-Lite lists them, become the agent's effort choices.
 * Each choice sends that `reasoning_effort` and nothing else; a model listed without efforts gets no
 * choice, so the agent never sends an effort Gateway-Lite can't map.
 */
function reasoningFields(efforts: unknown): Pick<GatewayModel, "reasoning" | "variants"> {
  const list = Array.isArray(efforts)
    ? efforts.filter((effort): effort is string => typeof effort === "string" && !!effort)
    : []
  if (!list.length) return {}
  return { reasoning: true, variants: Object.fromEntries(list.map((effort) => [effort, { reasoningEffort: effort }])) }
}

const tokens = (value: unknown) =>
  typeof value === "number" && Number.isInteger(value) && value > 0 ? value : undefined

/**
 * IQ-017: what Gateway-Lite's capability registry knows about a model. The context window gives the
 * agent its context bar and auto-compaction; an output limit can only lower what the agent asks for;
 * a model known to take images gets attachments. An unknown value is left out, never guessed: the
 * agent's own defaults stay (0 means "not known" to it).
 */
function capabilityFields(model: ListedModel): Pick<GatewayModel, "limit" | "attachment" | "modalities"> {
  const context = tokens(model.context_length)
  const output = tokens(model.max_output_tokens)
  const input = tokens(model.max_input_tokens)
  return {
    ...(context !== undefined || output !== undefined
      ? {
          limit: {
            context: context ?? 0,
            ...(input !== undefined && context !== undefined && input < context ? { input } : {}),
            output: output ?? 0,
          },
        }
      : {}),
    ...(model.vision === true ? { attachment: true, modalities: { input: ["text", "image"] } } : {}),
  }
}

/**
 * AG-026: what a combo or auto model takes depends on its steps, which change. The agent's config is
 * merged, not replaced, so a route that no longer takes images, or whose context is no longer known
 * (0 to the agent), has to say so, or the old answer would stay.
 */
function routeFields(model: ListedModel): Pick<GatewayModel, "limit" | "attachment" | "modalities"> {
  const known = capabilityFields(model)
  return {
    ...known,
    limit: known.limit ?? { context: 0, output: 0 },
    ...(model.vision === true ? {} : { attachment: false, modalities: { input: ["text"] } }),
  }
}

/** The models Gateway-Lite serves to the agent, or none when it cannot be reached in time. */
export async function fetchGatewayModels(
  host: GatewayHost,
  options: { toolCall?: boolean } = {},
): Promise<GatewayModels> {
  return (await fetchGatewayList(host, options)).models
}

/** The same, with what the default model (auto-max) takes (AG-026). */
async function fetchGatewayList(
  host: GatewayHost,
  options: { toolCall?: boolean } = {},
): Promise<{ models: GatewayModels; auto: GatewayModel; strict?: boolean }> {
  const key = await fetchGatewayKey((command) => host.runCommand(command))
  const request = host.fetch ?? fetch
  const list = await request(`${trimSlash(host.baseUrl())}/models`, {
    headers: gatewayAuthHeaders(key),
    signal: AbortSignal.timeout(2500),
  })
    .then(async (response) => (response.ok ? ((await response.json()) as ModelList) : {}))
    .catch((): ModelList => ({}))
  const models = Object.fromEntries(
    (list.data ?? []).flatMap((model) =>
      typeof model.id === "string"
        ? [
            [
              model.id,
              {
                name: model.name || model.id,
                ...(options.toolCall ? { tool_call: true } : {}),
                ...reasoningFields(model.reasoning_efforts),
                ...(model.id.startsWith(`${GATEWAY_PROVIDER_ID}/`) ? routeFields(model) : capabilityFields(model)),
              },
            ],
          ]
        : [],
    ),
  )
  // Without an answer nothing is known, so what an earlier run wrote stays.
  // auto-max says only whether it takes images: its context stays the agent's own affair.
  const { limit: _, ...auto } = routeFields({ vision: list.auto_max?.vision })
  return {
    models,
    auto: { name: DEFAULT_OPTION.name, ...(list.data ? auto : {}) },
    ...(typeof list.strict === "boolean" ? { strict: list.strict } : {}),
  }
}

/**
 * The "cannonbolt" provider entry. The config keeps the key's {env:...} reference, never the key.
 * `strict` (IQ-018) keeps the engine's own requests, such as titles, on the picked model; an unknown
 * value is left out, so an earlier one stays.
 */
export function gatewayProviderConfig(baseURL: string, models: GatewayModels, strict?: boolean) {
  const options = { baseURL, apiKey: GATEWAY_KEY_REF, ...(strict === undefined ? {} : { strict }) }
  return { npm: PROVIDER_SDK, name: GATEWAY_PROVIDER_NAME, options, models }
}

/**
 * Keeps the agent's Gateway-Lite provider in its global config. Concurrent calls share one run; the
 * next call after it settles runs again, so a sign-in never keeps a stale anonymous route.
 */
export class GatewayProviderSync {
  private running: Promise<void> | null = null

  constructor(private readonly host: GatewayHost) {}

  /** Forgets a run in progress, after an auth change. */
  reset(): void {
    this.running = null
  }

  ensure(client: GatewayClient | null, directory: string, settings: SnapshotSettings): Promise<void> {
    if (this.running) return this.running
    this.running = this.write(client, directory, settings).finally(() => {
      this.running = null
    })
    return this.running
  }

  private async write(client: GatewayClient | null, directory: string, settings: SnapshotSettings): Promise<void> {
    if (!client) return
    const baseURL = this.host.baseUrl()
    const { data } = await client.global.config.get({ throwOnError: true })
    const providers = ((data ?? {}) as Record<string, unknown>).provider as Record<string, unknown> | undefined
    const current = providers?.kilo as Record<string, unknown> | undefined
    const profile = await client.kilo
      .profile()
      .then((r) => r.data ?? null)
      .catch(() => null)
    const { models, auto, strict } = await fetchGatewayList(this.host)
    // The address changed while this ran (AG-007): the run for the new address writes instead.
    if (this.host.baseUrl() !== baseURL) return
    if (profile) {
      // A signed-in Kilo account must use the native Kilo model route so Auto models, account
      // quota, and Kilo's failover logic are respected. The local Gateway-Lite route is only the
      // unauthenticated fallback, so remove it if an earlier run wrote it.
      if (current?.name === LEGACY_KILO_ROUTE_NAME) await removeLegacyKiloRoute(client, directory, settings)
      await client.global.config.update(
        { config: { provider: { [GATEWAY_PROVIDER_ID]: gatewayProviderConfig(baseURL, models, strict) } } },
        { throwOnError: true },
      )
      return
    }
    await client.global.config.update(
      {
        config: {
          provider: {
            [GATEWAY_PROVIDER_ID]: gatewayProviderConfig(baseURL, models, strict),
            kilo: {
              ...gatewayProviderConfig(baseURL, { "auto-max": auto, ...models }, strict),
              name: LEGACY_KILO_ROUTE_NAME,
            },
          },
        },
      },
      { throwOnError: true },
    )
  }
}

/** How long to wait for a burst of setting changes to settle before reconnecting. */
export const ADDRESS_SETTLE_MS = 150

/**
 * Calls onChange once the Gateway-Lite address really changes (AG-007), for example when the core
 * extension starts Gateway-Lite on a new port. Repeated writes of the same address do nothing.
 */
export function watchGatewayAddress(
  host: GatewayHost,
  onChange: (baseUrl: string) => void,
  settleMs = ADDRESS_SETTLE_MS,
) {
  let applied = host.baseUrl()
  let timer: ReturnType<typeof setTimeout> | undefined
  const subscription = host.onBaseUrlChange?.(() => {
    if (timer) clearTimeout(timer)
    timer = setTimeout(() => {
      timer = undefined
      const next = host.baseUrl()
      if (next === applied) return
      applied = next
      onChange(next)
    }, settleMs)
  })
  return {
    dispose() {
      if (timer) clearTimeout(timer)
      subscription?.dispose()
    },
  }
}

async function removeLegacyKiloRoute(
  client: GatewayClient,
  directory: string,
  settings: SnapshotSettings,
): Promise<void> {
  const snapshot = await fetchSnapshot(client, directory, settings)
  const target = snapshot.targets?.global
  if (!target) return
  await client.config.overlayUpdate(
    {
      scope: "global",
      set: {},
      unset: [["provider", "kilo"]],
      directory,
      expected: { path: target.path, revision: target.revision },
    },
    { throwOnError: true },
  )
}

/**
 * Registers a newly enabled Gateway-Lite model before the webview selects it. Models can be
 * tested and enabled after the agent's config was loaded, so the provider catalog is refreshed.
 */
export async function registerGatewayModel(
  client: GatewayClient | null,
  host: GatewayHost,
  modelID: string,
  name: string,
): Promise<void> {
  if (!client) throw new Error("The Agent client is not ready.")
  const baseURL = trimSlash(host.baseUrl())
  const current = await client.global.config.get({ throwOnError: true })
  const existing = ((current.data ?? {}) as Record<string, any>).provider?.[GATEWAY_PROVIDER_ID] ?? {}
  const { models, strict } = await fetchGatewayList(host, { toolCall: true })
  models[modelID] = { ...(models[modelID] ?? {}), name, tool_call: true }
  await client.global.config.update(
    {
      config: {
        provider: {
          [GATEWAY_PROVIDER_ID]: {
            npm: existing.npm ?? PROVIDER_SDK,
            name: existing.name ?? GATEWAY_PROVIDER_NAME,
            // The loaded config has {env:...} already resolved; always store the reference, not the key.
            options: {
              ...(existing.options ?? {}),
              baseURL,
              apiKey: GATEWAY_KEY_REF,
              ...(strict === undefined ? {} : { strict }),
            },
            models: { ...(existing.models ?? {}), ...models },
          },
        },
      },
    },
    { throwOnError: true },
  )
}

type Post = (message: unknown) => void

/** The webview's "registerProviderModel" message: checks it, registers the model, and answers. */
export async function handleRegisterProviderModel(
  client: GatewayClient | null,
  host: GatewayHost,
  message: {
    requestId?: unknown
    providerID?: unknown
    gatewayProviderID?: unknown
    modelID?: unknown
    name?: unknown
  },
  post: Post,
): Promise<void> {
  const requestId = typeof message.requestId === "string" ? message.requestId : ""
  try {
    const providerID = typeof message.providerID === "string" ? message.providerID : ""
    const gatewayProviderID = typeof message.gatewayProviderID === "string" ? message.gatewayProviderID : ""
    const modelID = typeof message.modelID === "string" ? message.modelID : ""
    const name = typeof message.name === "string" ? message.name : modelID
    if (providerID !== GATEWAY_PROVIDER_ID || !gatewayProviderID || !modelID.startsWith(`${gatewayProviderID}/`)) {
      throw new Error("Invalid Gateway-Lite model selection.")
    }
    await registerGatewayModel(client, host, modelID, name)
    post({ type: "providerModelRegistered", requestId, ok: true })
  } catch (error) {
    post({
      type: "providerModelRegistered",
      requestId,
      ok: false,
      error: error instanceof Error ? error.message : String(error),
    })
  }
}

type GatewayResult = { type: "gateway.result"; id: string; ok: boolean; data?: unknown; error?: string }

/**
 * IQ-018: tells the engine that strict mode was switched, so its own requests (titles, commit
 * messages) follow at once. Gateway-Lite enforces the switch either way.
 */
async function applyStrict(client: GatewayClient | null, strict: boolean): Promise<void> {
  if (!client) return
  const { data } = await client.global.config.get({ throwOnError: true })
  const providers = ((data ?? {}) as { provider?: Record<string, { name?: string } | undefined> }).provider ?? {}
  // The engine merges the options, so the address and the key reference stay as they are.
  const ids = [
    ...(providers[GATEWAY_PROVIDER_ID] ? [GATEWAY_PROVIDER_ID] : []),
    ...(providers.kilo?.name === LEGACY_KILO_ROUTE_NAME ? ["kilo"] : []),
  ]
  if (!ids.length) return
  await client.global.config.update(
    { config: { provider: Object.fromEntries(ids.map((id) => [id, { options: { strict } }])) } },
    { throwOnError: true },
  )
}

/** What changes the models a combo or auto model can use, and so whether it takes images and how much it reads. */
const ROUTE_ACTIONS = new Set<unknown>(["combos.save", "combos.patch", "combos.remove", "models.patch"])

/**
 * Relays a Control Center "gateway.request" to the core extension and posts its answer. `refresh` reads the models
 * again after a change to them: a combo that is in use would keep what it took before (images, context).
 */
export async function relayGatewayRequest(
  host: GatewayHost,
  message: { id?: unknown; action?: unknown },
  post: Post,
  client: GatewayClient | null = null,
  refresh?: () => Promise<void>,
): Promise<void> {
  try {
    const result = await host.runCommand<GatewayResult | undefined>(PROVIDERS_REQUEST_COMMAND, message)
    const strict = (result?.data as { strictModel?: unknown } | undefined)?.strictModel
    if (message.action === "strict.set" && result?.ok && typeof strict === "boolean")
      await applyStrict(client, strict).catch((error) =>
        console.warn("[CannonBolt] The agent's config did not take the strict mode switch:", String(error)),
      )
    if (result) post(result)
    if (result?.ok && ROUTE_ACTIONS.has(message.action))
      void refresh?.().catch((error) =>
        console.warn("[CannonBolt] The agent's models weren't refreshed:", String(error)),
      )
  } catch (error) {
    post({ type: "gateway.result", id: message.id, ok: false, error: String(error) })
  }
}

/**
 * Handles the webview messages that belong to CannonBolt: registering a Gateway-Lite model and
 * Control Center requests. Returns false for every other message.
 */
export async function handleCannonBoltMessage(
  client: GatewayClient | null,
  host: GatewayHost,
  message: { type?: unknown; id?: unknown },
  post: Post,
  refresh?: () => Promise<void>,
): Promise<boolean> {
  if (message.type === "registerProviderModel") {
    // Every field is checked inside, so the loose message type is safe here.
    await handleRegisterProviderModel(client, host, message as Parameters<typeof handleRegisterProviderModel>[2], post)
    return true
  }
  if (message.type === "gateway.request") {
    await relayGatewayRequest(host, message, post, client, refresh)
    return true
  }
  return false
}

/** The connected providers, with Gateway-Lite counted as connected once it serves a model. */
export function withGatewayConnected(
  all: Array<{ id: string; models?: Record<string, unknown> }>,
  connected: string[],
): string[] {
  return all.some((provider) => provider.id === GATEWAY_PROVIDER_ID && Object.keys(provider.models ?? {}).length > 0)
    ? [...new Set([...connected, GATEWAY_PROVIDER_ID])]
    : connected
}

import type { IndexingConfig } from "@kilocode/kilo-indexing/config"
import type {
  IndexingDestination,
  IndexingDestinations,
  IndexingReach,
} from "@kilocode/kilo-indexing/destination-types"

export type IndexingScope = "global" | "project"
export type IndexingInheritance = "none" | "inherited" | "partial"
export type IndexingSource = "none" | "global" | "local" | "mixed" | "default"

function record(input: unknown): input is Record<string, unknown> {
  return typeof input === "object" && input !== null && !Array.isArray(input)
}

function mergeEffective(base: Record<string, unknown>, patch: Record<string, unknown>) {
  const result: Record<string, unknown> = { ...base }
  for (const [key, value] of Object.entries(patch)) {
    if (value === undefined) continue
    if (record(value) && record(result[key])) {
      result[key] = mergeEffective(result[key], value)
      continue
    }
    result[key] = value
  }
  return result
}

function mergeUpdate(base: Record<string, unknown>, patch: Record<string, unknown>) {
  const result: Record<string, unknown> = { ...base }
  for (const [key, value] of Object.entries(patch)) {
    if (record(value) && record(result[key])) {
      result[key] = mergeUpdate(result[key], value)
      continue
    }
    result[key] = value
  }
  return result
}

function get(input: IndexingConfig, path: readonly string[]) {
  return path.reduce<unknown>((value, key) => (record(value) ? value[key] : undefined), input)
}

export function indexingConfig(scope: IndexingScope, global: IndexingConfig, project: IndexingConfig) {
  if (scope === "global") return global
  return mergeEffective(global, project) as IndexingConfig
}

export function indexingUpdate(
  scope: IndexingScope,
  global: IndexingConfig,
  project: IndexingConfig,
  patch: IndexingConfig,
) {
  return mergeUpdate(scope === "global" ? global : project, patch) as IndexingConfig
}

export function indexingSource(
  scope: IndexingScope,
  global: IndexingConfig,
  project: IndexingConfig,
  paths: readonly (readonly string[])[],
): IndexingSource {
  if (scope !== "project") return "none"
  const local = paths.filter((path) => get(project, path) !== undefined).length
  const inherited = paths.filter((path) => get(project, path) === undefined && get(global, path) !== undefined).length
  if (local > 0 && inherited > 0) return "mixed"
  if (local > 0) return "local"
  if (inherited > 0) return "global"
  return "default"
}

export function indexingInheritance(
  scope: IndexingScope,
  global: IndexingConfig,
  project: IndexingConfig,
  paths: readonly (readonly string[])[],
): IndexingInheritance {
  const source = indexingSource(scope, global, project, paths)
  if (source === "global") return "inherited"
  if (source === "mixed") return "partial"
  return "none"
}

export function indexingDescription(description: string, inheritance: IndexingInheritance) {
  if (inheritance === "inherited") return `${description} Inherited from global config.`
  if (inheritance === "partial") return `${description} Some values are inherited from global config.`
  return description
}

// kilocode_change start - CannonBolt AG-014: the consent screen
const where = {
  here: "settings.indexing.sent.here",
  server: "settings.indexing.sent.server",
  away: "settings.indexing.sent.away",
} as const satisfies Record<IndexingReach, string>

function flow(what: "settings.indexing.sent.code" | "settings.indexing.sent.index", item: IndexingDestination) {
  // The host is already in the sentence unless it all stays here.
  const parts = [item.name, item.model, item.reach === "here" ? item.place : undefined]
  return {
    what,
    where: where[item.reach],
    reach: item.reach,
    place: item.place,
    detail: parts.filter(Boolean).join(" · "),
  }
}

/** One row for the code that is embedded, one for the index. */
export function indexingFlow(destinations: IndexingDestinations) {
  return [
    flow("settings.indexing.sent.code", destinations.embeddings),
    flow("settings.indexing.sent.index", destinations.store),
  ]
}

export function indexingNotes(destinations: IndexingDestinations) {
  const leaves = destinations.agree.length > 0
  return [
    "settings.indexing.sent.ignored" as const,
    ...(leaves ? ["settings.indexing.sent.secrets" as const] : []),
    ...(destinations.store.name === "LanceDB" ? ["settings.indexing.sent.download" as const] : []),
  ]
}

/** Consent holds only for the addresses the user agreed to. A changed provider asks again. */
export function indexingConsented(consent: boolean, agreed: readonly string[], destinations?: IndexingDestinations) {
  if (!consent) return false
  return (destinations?.agree ?? []).every((item) => agreed.includes(item))
}
// kilocode_change end

export function indexingEnabled(scope: IndexingScope, global: IndexingConfig, project: IndexingConfig) {
  return indexingConfig(scope, global, project).enabled === true
}

export function indexingEnabledInherited(scope: IndexingScope, global: IndexingConfig, project: IndexingConfig) {
  return indexingInheritance(scope, global, project, [["enabled"]]) === "inherited"
}

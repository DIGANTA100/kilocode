// kilocode_change - new file (CannonBolt): a save of the providers' model lists must not stop running agents
import { Effect, ScopedCache } from "effect"
import { isDeepEqual } from "remeda"
import type { InstanceState } from "@/effect/instance-state"
import { isRecord } from "@/util/record"

/**
 * A changed global config disposes every instance, which stops the agents at work in them. Gateway-Lite's
 * model lists change while agents work (a combo is edited, a model is added to the Agent, strict mode is
 * switched), and nothing but the providers reads them, so those changes are taken in place.
 */
export namespace ModelLists {
  type Entry = Record<string, unknown>

  const record = (value: unknown): Entry => (isRecord(value) ? value : {})

  /** A provider without what may change in place: its models, and Gateway-Lite's strict flag (IQ-018). */
  function fixed(provider: unknown) {
    const { models: _models, options, ...rest } = record(provider)
    const { strict: _strict, ...kept } = record(options)
    return { ...rest, options: kept }
  }

  /** Whether two global configs differ, and only in the model lists or strict flags of providers both have. */
  export function only(before: object, after: object): boolean {
    const { provider: from, ...old } = before as Entry
    const { provider: to, ...now } = after as Entry
    if (isDeepEqual(from, to) || !isDeepEqual(old, now)) return false
    const strip = (providers: unknown) =>
      Object.fromEntries(Object.entries(record(providers)).map(([id, provider]) => [id, fixed(provider)]))
    return isDeepEqual(strip(from), strip(to))
  }

  /** `current` with what changed from `before` to `after`. A value of its own (the project's) stays. */
  function follow(current: unknown, before: unknown, after: unknown): Entry {
    const old = record(before)
    const now = record(after)
    const result = { ...record(current) }
    for (const key of new Set([...Object.keys(old), ...Object.keys(now)])) {
      if (isDeepEqual(old[key], now[key]) || !isDeepEqual(result[key], old[key])) continue
      if (key in now) result[key] = now[key]
      else delete result[key]
    }
    return result
  }

  /**
   * Takes the change into a loaded config. The config object itself stays: plugins edit it once, when their
   * instance starts, so a reload would lose what they added.
   */
  export function apply(config: object, before: object, after: object): void {
    const target = config as { provider?: Entry }
    const from = record((before as Entry).provider)
    const to = record((after as Entry).provider)
    const providers = { ...target.provider }
    for (const id of Object.keys(to)) {
      if (!isRecord(providers[id]) || isDeepEqual(from[id], to[id])) continue
      const [current, old, now] = [record(providers[id]), record(from[id]), record(to[id])]
      const strict = (provider: Entry) => ({ strict: record(provider.options).strict })
      const options = { ...record(current.options), ...follow(strict(current), strict(old), strict(now)) }
      if (options.strict === undefined) delete options.strict
      providers[id] = { ...current, options, models: follow(current.models, old.models, now.models) }
    }
    target.provider = providers
  }

  /** Takes the change into every project's loaded config. One that is still loading is loaded again. */
  export const refresh = <A extends { config: object }, E, R>(
    state: InstanceState<A, E, R>,
    before: object,
    after: object,
  ) =>
    Effect.gen(function* () {
      const loading = [...state.lookups.keys()]
      state.lookups.clear()
      yield* Effect.forEach(loading, (directory) => ScopedCache.invalidate(state.cache, directory), { discard: true })
      for (const loaded of yield* ScopedCache.values(state.cache)) apply(loaded.config, before, after)
    })
}

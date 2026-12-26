import { Effect, ScopedCache, Scope } from "effect"
import { capture, type InstanceContext } from "@/kilocode/instance" // kilocode_change
import * as KiloInstanceState from "@/kilocode/effect/instance-state" // kilocode_change
import { InstanceRef, WorkspaceRef } from "./instance-ref"
import { registerDisposer } from "./instance-registry"
import { WorkspaceContext } from "@/control-plane/workspace-context"

const TypeId = "~opencode/InstanceState"

export interface InstanceState<A, E = never, R = never> {
  readonly [TypeId]: typeof TypeId
  readonly cache: ScopedCache.ScopedCache<string, A, E, R>
  readonly lookups: KiloInstanceState.Lookups<A, E> // kilocode_change
}

export const context = Effect.gen(function* () {
  const ctx = (yield* InstanceRef) ?? capture() // kilocode_change
  if (!ctx) return yield* Effect.die(new Error("InstanceRef not provided"))
  return ctx
})

export const workspaceID = Effect.gen(function* () {
  return (yield* WorkspaceRef) ?? WorkspaceContext.workspaceID
})

export const directory = Effect.map(context, (ctx) => ctx.directory)

export const make = <A, E = never, R = never>(
  init: (ctx: InstanceContext) => Effect.Effect<A, E, R | Scope.Scope>,
): Effect.Effect<InstanceState<A, E, Exclude<R, Scope.Scope>>, never, R | Scope.Scope> =>
  Effect.gen(function* () {
    // kilocode_change start - do not cache a lookup interrupted by a disconnected caller
    const cache = yield* ScopedCache.makeWith<string, A, E, R>({
      capacity: Number.POSITIVE_INFINITY,
      timeToLive: KiloInstanceState.ttl,
      // kilocode_change end
      lookup: () =>
        Effect.gen(function* () {
          return yield* init(yield* context)
        }),
    })

    // kilocode_change start - a caller after the disposal starts a new lookup instead of joining the old one
    const lookups: KiloInstanceState.Lookups<A, E> = new Map()
    const off = registerDisposer((directory) => {
      lookups.delete(directory)
      return Effect.runPromise(ScopedCache.invalidate(cache, directory))
    })
    // kilocode_change end
    yield* Effect.addFinalizer(() => Effect.sync(off))

    return {
      [TypeId]: TypeId,
      cache,
      lookups, // kilocode_change
    }
  })

export const get = <A, E, R>(self: InstanceState<A, E, R>) =>
  Effect.gen(function* () {
    return yield* KiloInstanceState.get(self.cache, self.lookups, yield* directory) // kilocode_change
  })

export const use = <A, E, R, B>(self: InstanceState<A, E, R>, select: (value: A) => B) => Effect.map(get(self), select)

export const useEffect = <A, E, R, B, E2, R2>(
  self: InstanceState<A, E, R>,
  select: (value: A) => Effect.Effect<B, E2, R2>,
) => Effect.flatMap(get(self), select)

export const has = <A, E, R>(self: InstanceState<A, E, R>) =>
  Effect.gen(function* () {
    return yield* ScopedCache.has(self.cache, yield* directory)
  })

export const invalidate = <A, E, R>(self: InstanceState<A, E, R>) =>
  Effect.gen(function* () {
    // kilocode_change start
    const dir = yield* directory
    self.lookups.delete(dir)
    return yield* ScopedCache.invalidate(self.cache, dir)
    // kilocode_change end
  })

export * as InstanceState from "./instance-state"

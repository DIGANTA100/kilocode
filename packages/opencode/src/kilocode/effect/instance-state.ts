import { Duration, Effect, Exit, Fiber, ScopedCache } from "effect"

interface Lookup<A, E> {
  fiber?: Fiber.Fiber<A, E>
  callers: number
}

/** Lookups that are still running, by directory, with the number of callers waiting for each. */
export type Lookups<A, E> = Map<string, Lookup<A, E>>

/**
 * Read the value for a directory, sharing one running lookup between its callers.
 *
 * On its own, ScopedCache runs the lookup on the first caller's fiber. When that client disconnected,
 * every other caller got its interruption, and because Effect's Deferred drops an interrupted waiter
 * from the list it is walking, every second one was never woken: a new worktree's agent hung before
 * its first model call. So the lookup has its own fiber, and only its last caller's leaving stops it.
 */
export const get = <A, E, R>(
  cache: ScopedCache.ScopedCache<string, A, E, R>,
  lookups: Lookups<A, E>,
  directory: string,
): Effect.Effect<A, E, R> =>
  Effect.uninterruptibleMask((restore) =>
    Effect.gen(function* () {
      const running = lookups.get(directory)
      if (!running && (yield* ScopedCache.has(cache, directory)))
        return yield* restore(ScopedCache.get(cache, directory))

      const lookup: Lookup<A, E> = running ?? { callers: 0 }
      lookup.callers++
      // The lookup may run far enough to let other callers in before the fork returns, so it
      // registers itself first.
      const fiber =
        lookup.fiber ??
        (yield* Effect.withFiber<A, E, R>((self) => {
          lookup.fiber = self as Fiber.Fiber<A, E>
          lookups.set(directory, lookup)
          return ScopedCache.get(cache, directory)
        }).pipe(Effect.forkDetach({ startImmediately: true })))
      const forget = () => {
        if (lookups.get(directory) === lookup) lookups.delete(directory)
      }
      if (!running) fiber.addObserver(forget)

      return yield* restore(Fiber.join(fiber)).pipe(
        Effect.onExit(() => {
          if (--lookup.callers > 0 || fiber.pollUnsafe()) return Effect.void
          forget()
          return Fiber.interrupt(fiber)
        }),
      )
    }),
  )

/**
 * Cache lifetime for an InstanceState lookup. When the last client waiting for a lookup
 * disconnects, the lookup is interrupted. That interruption is not a result: expire it at
 * once so the next caller closes the abandoned scope (running the finalizers it registered)
 * and builds the state again. Real values and failures stay cached.
 */
export const ttl = <A, E>(exit: Exit.Exit<A, E>) => (Exit.hasInterrupts(exit) ? Duration.zero : Duration.infinity)

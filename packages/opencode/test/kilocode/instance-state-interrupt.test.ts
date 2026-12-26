import { expect } from "bun:test"
import { CrossSpawnSpawner } from "@opencode-ai/core/cross-spawn-spawner"
import { LayerNode } from "@opencode-ai/core/effect/layer-node"
import { Deferred, Effect, Exit, Fiber, Layer, Option } from "effect"
import * as Refresh from "@opencode-ai/core/kilocode/models-refresh"
import { InstanceState } from "@/effect/instance-state"
import * as ModelsRefresh from "@/kilocode/provider/models-refresh"
import { provideInstanceEffect, testInstanceStoreLayer, tmpdirScoped } from "../fixture/fixture"
import { testEffect } from "../lib/effect"

const it = testEffect(Layer.mergeAll(LayerNode.compile(CrossSpawnSpawner.node), testInstanceStoreLayer))

const access = <A, E>(state: InstanceState.InstanceState<A, E>, dir: string) =>
  InstanceState.get(state).pipe(provideInstanceEffect(dir))

it.live("InstanceState retries a lookup whose caller was interrupted", () =>
  Effect.gen(function* () {
    const dir = yield* tmpdirScoped()
    const started = yield* Deferred.make<void>()
    const released: number[] = []
    let n = 0
    const state = yield* InstanceState.make(() =>
      Effect.gen(function* () {
        const id = ++n
        yield* Effect.addFinalizer(() => Effect.sync(() => released.push(id)))
        if (id === 1) {
          yield* Deferred.succeed(started, undefined)
          return yield* Effect.never
        }
        return id
      }),
    )

    // A client that disconnects mid-lookup interrupts the request fiber running it.
    const fiber = yield* access(state, dir).pipe(Effect.forkScoped)
    yield* Deferred.await(started)
    yield* Fiber.interrupt(fiber)

    // The next caller gets a fresh value instead of the cached interruption, and the
    // abandoned lookup's resources are released.
    expect(yield* access(state, dir)).toBe(2)
    expect(released).toEqual([1])
  }),
)

it.live("InstanceState still caches a lookup that failed", () =>
  Effect.gen(function* () {
    const dir = yield* tmpdirScoped()
    let n = 0
    const state = yield* InstanceState.make(() => Effect.suspend(() => Effect.fail(++n)))

    const a = yield* access(state, dir).pipe(Effect.flip)
    const b = yield* access(state, dir).pipe(Effect.flip)

    expect(a).toBe(1)
    expect(b).toBe(1)
  }),
)

// Several requests for a new worktree wait on one lookup. When the client that started it
// disconnected, one waiter was interrupted and the next one waited forever (CannonBolt AG-021).
it.live("InstanceState finishes a lookup for the callers still waiting when the first one leaves", () =>
  Effect.gen(function* () {
    const dir = yield* tmpdirScoped()
    const started = yield* Deferred.make<void>()
    const ready = yield* Deferred.make<void>()
    let n = 0
    const state = yield* InstanceState.make(() =>
      Effect.gen(function* () {
        const id = ++n
        yield* Deferred.succeed(started, undefined)
        yield* Deferred.await(ready)
        return id
      }),
    )

    const first = yield* access(state, dir).pipe(Effect.forkScoped)
    yield* Deferred.await(started)
    const waiting = yield* Effect.forEach([1, 2, 3], () =>
      access(state, dir).pipe(Effect.forkScoped({ startImmediately: true })),
    )
    yield* Effect.sleep("20 millis")
    yield* Fiber.interrupt(first)
    yield* Deferred.succeed(ready, undefined)

    const exits = yield* Effect.forEach(waiting, (fiber) => Fiber.await(fiber).pipe(Effect.timeoutOption("2 seconds")))
    expect(exits.map(Option.map((exit) => (Exit.isSuccess(exit) ? exit.value : "interrupted")))).toEqual([
      Option.some(1),
      Option.some(1),
      Option.some(1),
    ])
    expect(yield* access(state, dir)).toBe(1)
  }),
)

it.live("InstanceState abandons a lookup when its last caller leaves", () =>
  Effect.gen(function* () {
    const dir = yield* tmpdirScoped()
    const started = yield* Deferred.make<void>()
    let stopped = 0
    let n = 0
    const state = yield* InstanceState.make(() =>
      Effect.gen(function* () {
        if (++n > 1) return n
        yield* Deferred.succeed(started, undefined)
        return yield* Effect.never.pipe(Effect.onInterrupt(() => Effect.sync(() => stopped++)))
      }),
    )

    const first = yield* access(state, dir).pipe(Effect.forkScoped)
    yield* Deferred.await(started)
    const second = yield* access(state, dir).pipe(Effect.forkScoped({ startImmediately: true }))
    yield* Effect.sleep("20 millis")
    yield* Fiber.interrupt(first)
    expect(stopped).toBe(0)
    yield* Fiber.interrupt(second)
    expect(stopped).toBe(1)
    expect(yield* access(state, dir)).toBe(2)
  }),
)

it.live("InstanceState builds a new value for a caller that comes after the instance was dropped", () =>
  Effect.gen(function* () {
    const dir = yield* tmpdirScoped()
    const started = yield* Deferred.make<void>()
    const ready = yield* Deferred.make<void>()
    let n = 0
    const state = yield* InstanceState.make(() =>
      Effect.gen(function* () {
        const id = ++n
        if (id === 1) {
          yield* Deferred.succeed(started, undefined)
          yield* Deferred.await(ready)
        }
        return id
      }),
    )

    const old = yield* access(state, dir).pipe(Effect.forkScoped)
    yield* Deferred.await(started)
    yield* InstanceState.invalidate(state).pipe(provideInstanceEffect(dir))
    expect(yield* access(state, dir).pipe(Effect.timeoutOption("2 seconds"))).toEqual(Option.some(2))
    yield* Deferred.succeed(ready, undefined)
    expect(yield* Fiber.join(old)).toBe(1)
    expect(yield* access(state, dir)).toBe(2)
  }),
)

it.live("a caller after a models refresh does not join a lookup from before it", () =>
  Effect.gen(function* () {
    const dir = yield* tmpdirScoped()
    const started = yield* Deferred.make<void>()
    const ready = yield* Deferred.make<void>()
    let n = 0
    const state = yield* InstanceState.make(() =>
      Effect.gen(function* () {
        const id = ++n
        if (id === 1) {
          yield* Deferred.succeed(started, undefined)
          yield* Deferred.await(ready)
        }
        return id
      }),
    )

    yield* ModelsRefresh.watch(state)
    const old = yield* access(state, dir).pipe(Effect.forkScoped)
    yield* Deferred.await(started)
    yield* Refresh.notify()
    expect(yield* access(state, dir).pipe(Effect.timeoutOption("2 seconds"))).toEqual(Option.some(2))
    yield* Deferred.succeed(ready, undefined)
    expect(yield* Fiber.join(old)).toBe(1)
    expect(yield* access(state, dir)).toBe(2)
  }),
)

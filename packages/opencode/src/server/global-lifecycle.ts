import { GlobalBus } from "@/bus/global"
import { InstanceStore } from "@/project/instance-store"
import { Effect } from "effect"
import { Event } from "./event"

export const emitGlobalDisposed = Effect.sync(() =>
  GlobalBus.emit("event", {
    directory: "global",
    payload: {
      type: Event.Disposed.type,
      properties: {},
    },
  }),
)

export const disposeAllInstancesAndEmitGlobalDisposed = Effect.fn("Server.disposeAllInstancesAndEmitGlobalDisposed")(
  // kilocode_change - `keepRunning`: projects with agents at work start again when they are done
  function* (options?: { swallowErrors?: boolean; keepRunning?: boolean }) {
    const store = yield* InstanceStore.Service
    const disposeAll = options?.keepRunning ? store.disposeIdle : store.disposeAll // kilocode_change
    yield* Effect.gen(function* () {
      yield* options?.swallowErrors
        ? disposeAll().pipe(Effect.catchCause((cause) => Effect.logWarning("global disposal failed", { cause })))
        : disposeAll()
      yield* emitGlobalDisposed
    }).pipe(Effect.uninterruptible)
  },
)

export * as GlobalLifecycle from "./global-lifecycle"

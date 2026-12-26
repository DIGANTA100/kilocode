import { ScopedCache } from "effect"
import * as Refresh from "@opencode-ai/core/kilocode/models-refresh"
import type { InstanceState } from "@/effect/instance-state"

export const watch = <A, E, R>(state: InstanceState<A, E, R>) =>
  Refresh.watch(() => {
    state.lookups.clear() // a caller after the refresh must not join a lookup from before it
    return ScopedCache.invalidateAll(state.cache)
  })

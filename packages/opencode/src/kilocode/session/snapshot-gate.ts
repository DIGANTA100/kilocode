// kilocode_change - new file (CannonBolt AG-034): tools wait for the step's first snapshot
//
// The processor takes a step's first snapshot while the model request goes out, instead of before
// it (git costs about a second per snapshot on Windows). Undo needs that snapshot to be taken before
// any tool changes a file, so every tool of the step waits for it before it runs.

type Executable = { execute?: (...args: any[]) => any }

export namespace KiloSnapshotGate {
  /** Makes each tool's execute wait for `ready` first. Tools without execute are left alone. */
  export function wrap<T extends Record<string, Executable>>(tools: T, ready: (() => Promise<unknown>) | undefined): T {
    if (!ready) return tools
    for (const item of Object.values(tools)) {
      const execute = item.execute
      if (!execute) continue
      item.execute = async (...args: any[]) => {
        await ready()
        return execute.apply(item, args)
      }
    }
    return tools
  }
}

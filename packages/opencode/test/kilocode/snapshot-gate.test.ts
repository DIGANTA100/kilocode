// kilocode_change - new file (CannonBolt AG-034): tools wait for the step's first snapshot
import { describe, expect, test } from "bun:test"
import { KiloSnapshotGate } from "../../src/kilocode/session/snapshot-gate"

describe("KiloSnapshotGate.wrap", () => {
  test("a tool starts only once the step's first snapshot is taken", async () => {
    const order: string[] = []
    let release!: () => void
    const snapshot = new Promise<void>((resolve) => (release = resolve))
    const tools = KiloSnapshotGate.wrap(
      {
        edit: {
          execute: async (args: { file: string }) => {
            order.push(`edit ${args.file}`)
            return "edited"
          },
        },
        listed: { description: "a tool without execute" } as { execute?: () => unknown },
      },
      () => snapshot.then(() => void order.push("snapshot")),
    )
    const running = tools.edit.execute!({ file: "a.ts" })
    await new Promise((resolve) => setTimeout(resolve, 20))
    expect(order).toEqual([])
    release()
    expect(await running).toBe("edited")
    expect(order).toEqual(["snapshot", "edit a.ts"])
    expect(tools.listed.execute).toBeUndefined()
  })

  test("keeps the tool's arguments, this and errors", async () => {
    const tools = KiloSnapshotGate.wrap(
      {
        fail: {
          name: "fail",
          execute(this: { name: string }, reason: string) {
            throw new Error(`${this.name}: ${reason}`)
          },
        },
      },
      async () => {},
    )
    await expect(tools.fail.execute!("no")).rejects.toThrow("fail: no")
  })

  test("without a processor that can wait, the tools are unchanged", () => {
    const execute = () => "same"
    const tools = KiloSnapshotGate.wrap({ read: { execute } }, undefined)
    expect(tools.read.execute).toBe(execute)
  })
})

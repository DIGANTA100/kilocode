// kilocode_change - new file (CannonBolt): a step's checkpoints start no more git processes than they need.
// On Windows, starting a process takes about 0.1 s and holds up everything else the engine does meanwhile.
import { afterAll, afterEach, beforeAll, describe, expect } from "bun:test"
import path from "path"
import { Effect, Layer } from "effect"
import type { ChildProcess } from "effect/unstable/process"
import { FSUtil } from "@opencode-ai/core/fs-util"
import { Global } from "@opencode-ai/core/global"
import { Hash } from "@opencode-ai/core/util/hash"
import { LayerNode } from "@opencode-ai/core/effect/layer-node"
import { AppProcess } from "@opencode-ai/core/process"
import { Snapshot } from "../../src/snapshot"
import { disposeAllInstances, requireInstance, testInstanceStoreLayer, TestInstance } from "../fixture/fixture"
import { testEffect } from "../lib/effect"

// The repack waits for a quiet repository; the test setup lets it run at once, in between the steps counted here.
const IDLE = "KILO_SNAPSHOT_MATERIALIZE_IDLE_MS"
const idle = process.env[IDLE]
beforeAll(() => {
  process.env[IDLE] = "600000"
})
afterAll(() => {
  if (idle === undefined) delete process.env[IDLE]
  else process.env[IDLE] = idle
})

afterEach(async () => {
  await disposeAllInstances()
})

const COMMANDS = ["rev-parse", "diff-files", "ls-files", "check-ignore", "add", "write-tree", "update-ref", "diff"]
const started: string[] = []
const counting = Layer.effect(
  AppProcess.Service,
  Effect.gen(function* () {
    const inner = yield* AppProcess.Service
    return AppProcess.Service.of({
      ...inner,
      run: (command, options) => {
        const args = (command as ChildProcess.StandardCommand).args ?? []
        started.push(args.find((item) => COMMANDS.includes(item)) ?? args.join(" "))
        return inner.run(command, options)
      },
    })
  }),
).pipe(Layer.provide(LayerNode.compile(AppProcess.node)))

const it = testEffect(
  Layer.mergeAll(
    LayerNode.compile(LayerNode.group([Snapshot.node, FSUtil.node]), [[AppProcess.node, counting]]),
    testInstanceStoreLayer,
  ),
)

const write = (file: string, content: string) => FSUtil.Service.use((fs) => fs.writeWithDirs(file, content))
const read = (file: string) => FSUtil.Service.use((fs) => fs.readFileString(file))
const exists = (file: string) => FSUtil.Service.use((fs) => fs.existsSafe(file))
const remove = (file: string) => FSUtil.Service.use((fs) => fs.remove(file, { recursive: true, force: true }))
const fwd = (...parts: string[]) => path.join(...parts).replaceAll("\\", "/")

/** What `run` starts, sorted: two of them run side by side. */
const during = <A, E, R>(run: Effect.Effect<A, E, R>) =>
  Effect.gen(function* () {
    started.length = 0
    const value = yield* run
    return { value, started: started.toSorted() }
  })

const repository = Effect.gen(function* () {
  const ctx = yield* requireInstance
  return path.join(Global.Path.data, "snapshot", ctx.project.id, Hash.fast(ctx.worktree))
})

const SCAN = ["diff-files", "ls-files"]

describe("undo", () => {
  // Git prints these names escaped unless it is told not to. Undo then took the file for a new one and deleted it.
  it.instance(
    "brings back several files whatever letters their names have",
    () =>
      Effect.gen(function* () {
        const dir = (yield* TestInstance).directory
        const names = ["plain.txt", " space.txt", "ü 1.txt", "日本語.txt", path.join("مجلد", "ملف.txt")]
        for (const name of names) yield* write(path.join(dir, name), "before")
        const snapshot = yield* Snapshot.Service
        const start = (yield* snapshot.track())!
        for (const name of names) yield* write(path.join(dir, name), "after")
        yield* write(path.join(dir, "é new.txt"), "new")

        const patch = yield* snapshot.patch(start)
        expect(patch.files.toSorted()).toEqual([...names, "é new.txt"].map((name) => fwd(dir, name)).toSorted())
        yield* snapshot.revert([patch])
        for (const name of names) expect(yield* read(path.join(dir, name)), name).toBe("before")
        expect(yield* exists(path.join(dir, "é new.txt"))).toBe(false)
      }),
    { git: true },
  )
})

describe("the git processes of a step's checkpoints", () => {
  it.instance(
    "a step that changes nothing only looks at the folder",
    () =>
      Effect.gen(function* () {
        const dir = (yield* TestInstance).directory
        yield* write(path.join(dir, "a.txt"), "A")
        const snapshot = yield* Snapshot.Service
        const first = (yield* snapshot.track())!
        expect(first).toBeTruthy()

        const start = yield* during(snapshot.track())
        expect(start).toEqual({ value: first, started: SCAN })
        const end = yield* during(snapshot.track())
        expect(end).toEqual({ value: first, started: SCAN })
        const patch = yield* during(snapshot.patch(first, end.value))
        expect(patch).toEqual({ value: { hash: first, files: [] }, started: [] })
      }),
    { git: true },
  )

  it.instance(
    "a step that changes files finds them without a second look, and can be undone",
    () =>
      Effect.gen(function* () {
        const dir = (yield* TestInstance).directory
        for (const name of ["a.txt", "b.txt", "ü 1.txt"]) yield* write(path.join(dir, name), "before")
        const snapshot = yield* Snapshot.Service
        const start = (yield* snapshot.track())!

        yield* write(path.join(dir, "a.txt"), "after")
        yield* write(path.join(dir, "ü 1.txt"), "after")
        yield* write(path.join(dir, "sub", "new.txt"), "new")
        yield* remove(path.join(dir, "b.txt"))
        const end = (yield* snapshot.track())!
        expect(end).not.toBe(start)

        const patch = yield* during(snapshot.patch(start, end))
        expect(patch.started).toEqual(["check-ignore", "diff"])
        const files = ["a.txt", "b.txt", "sub/new.txt", "ü 1.txt"].map((name) => fwd(dir, name))
        expect(patch.value.files.toSorted()).toEqual(files.toSorted())
        expect(yield* snapshot.patch(start)).toEqual(patch.value)

        yield* snapshot.revert([patch.value])
        for (const name of ["a.txt", "b.txt", "ü 1.txt"]) expect(yield* read(path.join(dir, name))).toBe("before")
        expect(yield* exists(path.join(dir, "sub", "new.txt"))).toBe(false)
        // The index was changed by that, so the next checkpoint is written again, and is the first one.
        expect(yield* snapshot.track()).toBe(start)
      }),
    { git: true },
  )

  it.instance(
    "going back to an older checkpoint is not taken for the newest one",
    () =>
      Effect.gen(function* () {
        const dir = (yield* TestInstance).directory
        yield* write(path.join(dir, "a.txt"), "1")
        const snapshot = yield* Snapshot.Service
        const one = (yield* snapshot.track())!
        yield* write(path.join(dir, "a.txt"), "2")
        const two = (yield* snapshot.track())!
        yield* snapshot.restore(one)
        expect(yield* snapshot.track()).toBe(one)
        yield* write(path.join(dir, "a.txt"), "2")
        expect(yield* snapshot.track()).toBe(two)
      }),
    { git: true },
  )

  it.instance(
    "a checkpoint is kept again when its pin, or the whole repository, is gone",
    () =>
      Effect.gen(function* () {
        const dir = (yield* TestInstance).directory
        yield* write(path.join(dir, "a.txt"), "A")
        const snapshot = yield* Snapshot.Service
        const hash = (yield* snapshot.track())!
        const gitdir = yield* repository

        yield* remove(path.join(gitdir, "refs", "kilo", "snapshots"))
        const again = yield* during(snapshot.track())
        expect(again).toEqual({ value: hash, started: [...SCAN, "update-ref", "write-tree"] })
        expect(yield* during(snapshot.track())).toEqual({ value: hash, started: SCAN })

        yield* remove(gitdir)
        expect(yield* snapshot.track()).toBe(hash)
        yield* write(path.join(dir, "a.txt"), "B")
        yield* snapshot.restore(hash)
        expect(yield* read(path.join(dir, "a.txt"))).toBe("A")
      }),
    { git: true },
  )

  it.instance("a folder without git has no exclude file to ask for", () =>
    Effect.gen(function* () {
      const dir = (yield* TestInstance).directory
      yield* write(path.join(dir, "a.txt"), "A")
      const snapshot = yield* Snapshot.Service
      const hash = (yield* snapshot.track())!
      expect(yield* during(snapshot.track())).toEqual({ value: hash, started: SCAN })
    }),
  )
})

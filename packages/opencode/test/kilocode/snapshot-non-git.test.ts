// kilocode_change - new file (CannonBolt AG-011): checkpoints in a folder that isn't a git repository.
// The agent's checkpoints are snapshots in a repository of their own, with the project as its work
// tree, so they need no repository in the project: in a plain folder they snapshot that folder.
import { afterEach, describe, expect, test } from "bun:test"
import os from "os"
import path from "path"
import { Effect, Layer } from "effect"
import { FSUtil } from "@opencode-ai/core/fs-util"
import { LayerNode } from "@opencode-ai/core/effect/layer-node"
import { Snapshot } from "../../src/snapshot"
import { disposeAllInstances, requireInstance, testInstanceStoreLayer, TestInstance } from "../fixture/fixture"
import { testEffect } from "../lib/effect"

afterEach(async () => {
  await disposeAllInstances()
})

const it = testEffect(
  Layer.mergeAll(LayerNode.compile(LayerNode.group([Snapshot.node, FSUtil.node])), testInstanceStoreLayer),
)

const write = (file: string, content: string) => FSUtil.Service.use((fs) => fs.writeWithDirs(file, content))
const read = (file: string) => FSUtil.Service.use((fs) => fs.readFileString(file))
const exists = (file: string) => FSUtil.Service.use((fs) => fs.existsSafe(file))
const remove = (file: string) => FSUtil.Service.use((fs) => fs.remove(file, { force: true }).pipe(Effect.ignore))
// Patch paths are /-separated on every platform.
const fwd = (...parts: string[]) => path.join(...parts).replaceAll("\\", "/")

describe("checkpoints in a folder without git", () => {
  it.instance("track, patch, revert and restore", () =>
    Effect.gen(function* () {
      const ctx = yield* requireInstance
      expect(ctx.project.vcs).toBeUndefined()
      const dir = (yield* TestInstance).directory
      yield* write(path.join(dir, "a.txt"), "A")
      yield* write(path.join(dir, "b.txt"), "B")
      yield* write(path.join(dir, "sub", "c.txt"), "C")
      const snapshot = yield* Snapshot.Service

      const before = yield* snapshot.track()
      expect(before).toBeTruthy()

      // One agent step: edit a file, add one, delete one.
      yield* write(path.join(dir, "a.txt"), "A changed")
      yield* write(path.join(dir, "new.txt"), "NEW")
      yield* remove(path.join(dir, "b.txt"))
      const patch = yield* snapshot.patch(before!)
      expect(patch.files.toSorted()).toEqual([fwd(dir, "a.txt"), fwd(dir, "b.txt"), fwd(dir, "new.txt")].toSorted())

      // Undo the step file by file.
      yield* snapshot.revert([patch])
      expect(yield* read(path.join(dir, "a.txt"))).toBe("A")
      expect(yield* read(path.join(dir, "b.txt"))).toBe("B")
      expect(yield* exists(path.join(dir, "new.txt"))).toBe(false)
      expect(yield* read(path.join(dir, "sub", "c.txt"))).toBe("C")

      // Or go back to a checkpoint as a whole.
      yield* write(path.join(dir, "sub", "c.txt"), "C changed")
      yield* snapshot.restore(before!)
      expect(yield* read(path.join(dir, "sub", "c.txt"))).toBe("C")
    }),
  )

  it.instance("leaves out installed dependencies and caches", () =>
    Effect.gen(function* () {
      const dir = (yield* TestInstance).directory
      yield* write(path.join(dir, "main.py"), "print(1)")
      const snapshot = yield* Snapshot.Service
      const before = yield* snapshot.track()
      expect(before).toBeTruthy()

      yield* write(path.join(dir, "node_modules", "left-pad", "index.js"), "module.exports = 1")
      yield* write(path.join(dir, ".venv", "lib", "site.py"), "x = 1")
      yield* write(path.join(dir, "__pycache__", "main.cpython-312.pyc"), "bytes")
      yield* write(path.join(dir, "main.py"), "print(2)")
      const patch = yield* snapshot.patch(before!)
      expect(patch.files).toEqual([fwd(dir, "main.py")])
    }),
  )

  it.instance("a project's own .gitignore still counts", () =>
    Effect.gen(function* () {
      const dir = (yield* TestInstance).directory
      yield* write(path.join(dir, ".gitignore"), "build/\n")
      yield* write(path.join(dir, "app.js"), "1")
      const snapshot = yield* Snapshot.Service
      const before = yield* snapshot.track()
      yield* write(path.join(dir, "build", "out.js"), "2")
      yield* write(path.join(dir, "app.js"), "3")
      expect((yield* snapshot.patch(before!)).files).toEqual([fwd(dir, "app.js")])
    }),
  )
})

describe("which folder a checkpoint covers", () => {
  test("a git project's worktree", () => {
    expect(Snapshot.root({ vcs: "git", worktree: "/repo", directory: "/repo/packages/app" })).toBe("/repo")
  })

  test("a plain folder, as opened", () => {
    const dir = path.join(os.tmpdir(), "plain-project")
    expect(Snapshot.root({ vcs: undefined, worktree: "/", directory: dir })).toBe(dir)
  })

  test("never a drive root or the home folder", () => {
    expect(Snapshot.root({ vcs: undefined, worktree: "/", directory: path.parse(process.cwd()).root })).toBeUndefined()
    expect(Snapshot.root({ vcs: undefined, worktree: "/", directory: os.homedir() })).toBeUndefined()
    expect(Snapshot.root({ vcs: undefined, worktree: "/", directory: os.homedir() + path.sep })).toBeUndefined()
    if (process.platform === "win32") {
      expect(Snapshot.root({ vcs: undefined, worktree: "/", directory: os.homedir().toUpperCase() })).toBeUndefined()
    }
  })
})

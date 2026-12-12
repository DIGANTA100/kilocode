// kilocode_change - new file (CannonBolt AG-032): a worktree given by its 8.3 short Windows path
// (C:\Users\RUNNER~1\..., as a CI runner's temp folder is) is the same worktree as its long path.
import { $ } from "bun"
import { describe, expect } from "bun:test"
import * as fs from "fs/promises"
import path from "path"
import { LayerNode } from "@opencode-ai/core/effect/layer-node"
import { Effect } from "effect"
import { InstanceBootstrap } from "../../src/project/bootstrap"
import { InstanceStore } from "../../src/project/instance-store"
import { Worktree } from "../../src/worktree"
import { TestInstance } from "../fixture/fixture"
import { testEffect } from "../lib/effect"

const it = testEffect(LayerNode.compile(Worktree.node, [[InstanceStore.bootstrapNode, InstanceBootstrap.node]]))
const wintest = process.platform === "win32" ? it.instance : it.instance.skip

// Windows' own short form of a folder that exists.
function shortPath(dir: string) {
  const script = `(New-Object -ComObject Scripting.FileSystemObject).GetFolder('${dir.replace(/'/g, "''")}').ShortPath`
  const result = Bun.spawnSync(["powershell.exe", "-NoProfile", "-Command", script])
  return result.stdout.toString().trim()
}

const exists = (target: string) =>
  fs
    .stat(target)
    .then(() => true)
    .catch(() => false)

// A worktree with a name too long for 8.3, so Windows gives it a short form.
const addWorktree = Effect.fnUntraced(function* (root: string, label: string) {
  const name = `short-path-${label}-${Date.now().toString(36)}`
  const branch = `opencode/${name}`
  const dir = path.join(root, "..", name)
  yield* Effect.promise(() => $`git worktree add -b ${branch} ${dir}`.cwd(root).quiet())
  const short = shortPath(dir)
  // Short names can be turned off on a volume; then there is nothing to test.
  expect(short).not.toBe("")
  expect(short.toLowerCase()).not.toBe(dir.toLowerCase())
  return { name, branch, dir, short }
})

describe("Worktree with a short Windows path", () => {
  wintest(
    "remove takes the worktree and its branch",
    () =>
      Effect.gen(function* () {
        const root = (yield* TestInstance).directory
        const svc = yield* Worktree.Service
        const { name, branch, dir, short } = yield* addWorktree(root, "remove")

        expect(yield* svc.remove({ directory: short })).toBe(true)

        expect(yield* Effect.promise(() => exists(dir))).toBe(false)
        // Before AG-032 only the folder went: git still listed the worktree, and the branch stayed.
        const list = yield* Effect.promise(() => $`git worktree list --porcelain`.cwd(root).quiet().text())
        expect(list).not.toContain(name)
        const branches = yield* Effect.promise(() => $`git branch --list ${branch}`.cwd(root).quiet().text())
        expect(branches.trim()).toBe("")
      }),
    { git: true },
  )

  wintest(
    "reset finds the worktree",
    () =>
      Effect.gen(function* () {
        const root = (yield* TestInstance).directory
        const svc = yield* Worktree.Service
        const { dir, short } = yield* addWorktree(root, "reset")
        yield* Effect.promise(() => Bun.write(path.join(dir, "scratch.txt"), "left behind"))

        // Before AG-032: ResetFailedError "Worktree not found".
        expect(yield* svc.reset({ directory: short })).toBe(true)
        expect(yield* Effect.promise(() => exists(path.join(dir, "scratch.txt")))).toBe(false)

        yield* svc.remove({ directory: dir })
      }),
    { git: true },
  )
})

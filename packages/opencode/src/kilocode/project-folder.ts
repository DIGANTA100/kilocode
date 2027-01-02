// kilocode_change - new file (CannonBolt): the folder CannonBolt keeps its files in inside a project.
// New projects use `.cannonbolt`, where rules, commands and specs already are. A project that an older
// version set up keeps its state and worktrees in `.kilo`: moving worktrees would break the ones in use.
// Keep in step with `projectDir` in packages/kilo-vscode/src/agent-manager/constants.ts.
import path from "path"
import { existsSync } from "fs"

export namespace ProjectFolder {
  export const NAME = ".cannonbolt"
  export const OLD = ".kilo"
  /** Every folder that can hold Agent Manager's files, the legacy one included. */
  export const ALL: readonly string[] = [NAME, OLD, ".kilocode"]

  const KEPT = ["agent-manager.json", "worktrees"]

  /** The folder that holds Agent Manager's state and worktrees in this project. */
  export function name(root: string) {
    const has = (dir: string) => KEPT.some((item) => existsSync(path.join(root, dir, item)))
    if (has(NAME)) return NAME
    return has(OLD) || has(".kilocode") ? OLD : NAME
  }

  /** The worktrees folder that `worktree` is in, or the new one when it is in neither. Lexical only. */
  export function managed(root: string, worktree: string) {
    const old = path.resolve(root, OLD, "worktrees")
    const inside = path.relative(old, path.resolve(worktree))
    if (!inside.startsWith("..") && !path.isAbsolute(inside)) return old
    return path.resolve(root, NAME, "worktrees")
  }

  /** A plan file: where an older version saved it, otherwise in the new folder. */
  export function plan(root: string, file: string) {
    const old = path.join(root, OLD, "plans", file)
    return existsSync(old) ? old : path.join(root, NAME, "plans", file)
  }
}

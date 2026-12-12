// kilocode_change - new file (CannonBolt AG-011): which folder the agent's checkpoints cover.
import os from "os"
import path from "path"

export namespace KiloSnapshotRoot {
  /**
   * Left out of checkpoints in a folder without git, where no .gitignore may say so: installed
   * dependencies and caches, which are large, can be rebuilt, and the agent rarely edits.
   */
  export const EXCLUDES = ["node_modules/", ".venv/", "__pycache__/"]

  const same = (a: string, b: string) => (process.platform === "win32" ? a.toLowerCase() === b.toLowerCase() : a === b)

  /**
   * The work tree of a project's checkpoints. A git project's worktree, as before. A folder
   * without git is covered as opened, since the engine's own worktree for it is "/". Never a
   * drive root or the home folder: a checkpoint of either would copy far more than a project.
   */
  export function root(input: { vcs?: string; worktree: string; directory: string }): string | undefined {
    if (input.vcs === "git") return input.worktree
    const dir = path.resolve(input.directory)
    if (same(dir, path.parse(dir).root)) return undefined
    if (same(dir, path.resolve(os.homedir()))) return undefined
    return dir
  }
}

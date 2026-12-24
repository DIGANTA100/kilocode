// kilocode_change - new file (CannonBolt AG-024): custom slash commands from CannonBolt's own folders
//
// Upstream loads `{command,commands}/**/*.md` from every config folder (`.kilocode`, `.kilo`, the global
// config folder). CannonBolt also reads `.cannonbolt/commands` in the project and `~/.cannonbolt/commands`,
// the way AG-013 added `.cannonbolt/rules`. Only commands: `.cannonbolt` does not join the config folders
// (`Config.directories()`), so no agents, modes, plugins, skills or custom tools load from it.
import { FSUtil } from "@opencode-ai/core/fs-util"
import { Flag } from "@opencode-ai/core/flag/flag"
import { Global } from "@opencode-ai/core/global"
import { Effect } from "effect"
import { primaryPaths } from "../primary-worktree"

export namespace KiloCannonboltCommands {
  export const NAME = ".cannonbolt"

  /**
   * The `.cannonbolt` folders whose commands load, in the order of the `.kilo` folders: the primary
   * checkout's (for a linked worktree), the project's (nearest first), then the home folder's. Commands
   * merge in this order after every config folder, so for the same name a `.cannonbolt` command wins over
   * a `.kilo` or `.kilocode` one.
   */
  export const directories = Effect.fn("KiloCannonboltCommands.directories")(function* (
    directory: string,
    worktree: string,
  ) {
    const afs = yield* FSUtil.Service
    const primary = Flag.KILO_DISABLE_PROJECT_CONFIG ? [] : yield* primaryPaths(directory, worktree, [NAME])
    const project = Flag.KILO_DISABLE_PROJECT_CONFIG
      ? []
      : yield* afs.up({ targets: [NAME], start: directory, stop: worktree })
    const home = yield* afs.up({ targets: [NAME], start: Global.Path.home, stop: Global.Path.home })
    return { primary, all: [...new Set([...primary, ...project, ...home])] }
  })
}

// kilocode_change - new file (CannonBolt): the "local" row showed grey placeholders for ever in a folder without a
// branch, without a first commit, or without git
import { describe, expect, it } from "bun:test"
import { GitOps } from "../../src/agent-manager/GitOps"
import { GitStatsPoller, type LocalStats } from "../../src/agent-manager/GitStatsPoller"
import type { GitStatsSource } from "../../src/agent-manager/git-stats-snapshot"

describe("the local row's stats", () => {
  const source = (branch: string): GitStatsSource => ({
    status: async () => ({ branch, dirty: true, head: "1", fingerprint: "1", untracked: [] }),
    refs: async () => ({ oids: new Map(), upstreams: new Map() }),
    diff: async () => ({ files: 1, additions: 5, deletions: 2 }),
  })
  const first = async (stats: GitStatsSource) => {
    const emitted: LocalStats[] = []
    const polls: string[] = []
    const poller = new GitStatsPoller({
      getWorktrees: () => [],
      getWorkspaceRoot: () => "/workspace",
      source: {
        ...stats,
        status: (dir: string) => {
          polls.push(dir)
          return stats.status(dir)
        },
      },
      onStats: () => undefined,
      onLocalStats: (next) => emitted.push(next),
      log: () => undefined,
      intervalMs: 5,
      git: new GitOps({ log: () => undefined, runGit: async () => "" }),
    })
    poller.setEnabled(true)
    while (polls.length < 3) await Bun.sleep(5)
    poller.stop()
    return emitted
  }
  const nothing = { files: 0, additions: 0, deletions: 0, ahead: 0, behind: 0 }

  it("answers for a folder without a branch: a detached HEAD", async () => {
    expect(await first(source("HEAD"))).toEqual([{ branch: "", ...nothing }])
  })

  it("answers for a folder that is no git repository", async () => {
    const broken = source("main")
    broken.status = async () => {
      throw new Error("not a git repository")
    }
    expect(await first(broken)).toEqual([{ branch: "", ...nothing }])
  })

  it("names the branch when its changes can't be read", async () => {
    const emitted = await first({
      ...source("main"),
      refs: async () => ({ oids: new Map(), upstreams: new Map([["refs/heads/main", "refs/remotes/origin/main"]]) }),
      diff: async () => {
        throw new Error("no commits yet")
      },
    })
    expect(emitted).toEqual([{ branch: "main", ...nothing }])
  })
})

// kilocode_change - new file (CannonBolt): git escapes a name like "ü.txt" unless it is asked not to. New files with
// such names were missing from the diff panels and from the counts, and the model read them escaped.
import { afterAll, beforeAll, describe, expect, it } from "bun:test"
import * as fs from "fs/promises"
import * as os from "os"
import * as path from "path"
import { GitOps } from "../../src/agent-manager/GitOps"
import { diffFile, diffSummary } from "../../src/agent-manager/local-diff"
import { createUnstagedDiffSource } from "../../src/diff/sources/unstaged"
import { getGitChangesContext } from "../../src/services/git/context"

const FILE = "日本 ü.txt"
const TRACKED = "é.txt"
const ops = new GitOps({ log: () => undefined })
const state = { dir: "" }

function run(...args: string[]) {
  const who = ["-c", "user.name=Test", "-c", "user.email=test@example.com"]
  const result = Bun.spawnSync({ cmd: ["git", ...who, ...args], cwd: state.dir, stdout: "pipe", stderr: "pipe" })
  if (result.exitCode !== 0) throw new Error(result.stderr.toString())
}

beforeAll(async () => {
  state.dir = await fs.mkdtemp(path.join(os.tmpdir(), "cb-git-names-"))
  run("init", "-q")
  await fs.writeFile(path.join(state.dir, TRACKED), "before\n")
  run("add", "-A")
  run("commit", "-q", "-m", "init")
  await fs.writeFile(path.join(state.dir, TRACKED), "after\n")
  await fs.writeFile(path.join(state.dir, FILE), "1\n2\n")
})

afterAll(async () => {
  ops.dispose()
  await fs.rm(state.dir, { recursive: true, force: true })
})

describe("a new file whatever letters its name has", () => {
  it("is in a worktree's diff", async () => {
    const files = await diffSummary(ops, state.dir, "HEAD")
    expect(files.map((item) => [item.file, item.status, item.additions])).toEqual([
      [TRACKED, "modified", 1],
      [FILE, "added", 2],
    ])
    expect((await diffFile(ops, state.dir, "HEAD", FILE))?.after).toBe("1\n2\n")
  })

  it("is in the unstaged changes", async () => {
    const source = createUnstagedDiffSource({ dir: () => state.dir, git: ops, log: () => undefined })
    const files = (await source.fetch()).diffs
    expect(files.map((item) => [item.file, item.status])).toEqual([
      [TRACKED, "modified"],
      [FILE, "added"],
    ])
    expect((await source.fetchFile!(FILE))?.after).toBe("1\n2\n")
  })

  it("is counted", async () => {
    expect(await ops.workingTreeStats(state.dir)).toEqual({ files: 2, additions: 3, deletions: 1 })
  })

  it("is named as it is in the changes the model reads", async () => {
    const { content } = await getGitChangesContext(state.dir)
    for (const text of [TRACKED, FILE, `diff --git a/${TRACKED} b/${TRACKED}`]) expect(content).toContain(text)
    expect(content).not.toContain("\\3")
  })
})

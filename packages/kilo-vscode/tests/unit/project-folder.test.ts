// kilocode_change - new file (CannonBolt): new projects keep Agent Manager's files in .cannonbolt, older ones in .kilo
import { afterEach, beforeEach, describe, expect, it } from "bun:test"
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import { projectDir, scriptDirs } from "../../src/agent-manager/constants"
import { RunScriptService } from "../../src/agent-manager/run/service"
import { SetupScriptService } from "../../src/agent-manager/SetupScriptService"
import { WorktreeStateManager } from "../../src/agent-manager/WorktreeStateManager"
import { worktreesFolder } from "../../webview-ui/agent-manager/orphans/dialog-logic"
import { dict } from "../../webview-ui/agent-manager/i18n/en"
import manifest from "../../package.json"

let root: string
beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), "project-folder-"))
})
afterEach(() => {
  fs.rmSync(root, { recursive: true, force: true })
})

const put = (...parts: string[]) => {
  const file = path.join(root, ...parts)
  fs.mkdirSync(path.dirname(file), { recursive: true })
  fs.writeFileSync(file, "{}")
  return file
}

describe("the project's folder", () => {
  it("is .cannonbolt in a new project, also when .kilo holds only settings", () => {
    expect(projectDir(root)).toBe(".cannonbolt")
    put(".kilo", "kilo.jsonc")
    expect(projectDir(root)).toBe(".cannonbolt")
  })

  it("stays .kilo where an older version keeps its state or worktrees", () => {
    put(".cannonbolt", "rules", "style.md")
    put(".kilo", "agent-manager.json")
    expect(projectDir(root)).toBe(".kilo")
    fs.rmSync(path.join(root, ".kilo"), { recursive: true })
    put(".kilo", "worktrees", "fix", "file")
    expect(projectDir(root)).toBe(".kilo")
    fs.rmSync(path.join(root, ".kilo"), { recursive: true })
    put(".kilocode", "agent-manager.json")
    expect(projectDir(root)).toBe(".kilo")
  })

  it("stays .cannonbolt once the state is there", () => {
    put(".cannonbolt", "agent-manager.json")
    put(".kilo", "agent-manager.json")
    expect(projectDir(root)).toBe(".cannonbolt")
    expect(scriptDirs(root)).toEqual([path.join(root, ".cannonbolt"), path.join(root, ".kilo")])
  })

  it("gets the state of a project opened for the first time, and no .kilo", async () => {
    const state = new WorktreeStateManager(root, () => {})
    await state.load()
    state.addWorktree({ branch: "fix", path: "/repo/fix", parentBranch: "main" })
    await state.flush()
    expect(fs.existsSync(path.join(root, ".cannonbolt", "agent-manager.json"))).toBe(true)
    expect(fs.existsSync(path.join(root, ".kilo"))).toBe(false)
  })

  it("keeps the worktrees of an older project in view", async () => {
    const before = put(".kilo", "agent-manager.json")
    fs.writeFileSync(
      before,
      JSON.stringify({
        worktrees: { a: { branch: "fix", path: "/repo/fix", parentBranch: "main", createdAt: "2026-01-01" } },
        sessions: {},
      }),
    )
    const state = new WorktreeStateManager(root, () => {})
    await state.load()
    expect(state.getWorktrees().map((item) => item.branch)).toEqual(["fix"])
    await state.flush()
    expect(fs.existsSync(path.join(root, ".cannonbolt"))).toBe(false)
  })
})

describe("setup and run scripts", () => {
  it("are made in .cannonbolt", async () => {
    const setup = new SetupScriptService(root)
    const run = new RunScriptService(root)
    await setup.createDefaultScript()
    await run.createDefaultScript()
    expect(path.dirname(setup.getScriptPath())).toBe(path.join(root, ".cannonbolt"))
    expect(path.dirname(run.getScriptPath())).toBe(path.join(root, ".cannonbolt"))
    expect(fs.existsSync(path.join(root, ".kilo"))).toBe(false)
  })

  it("still work from .kilo, and the project's own folder wins", () => {
    const old = [put(".kilo", "setup-script.ps1"), put(".kilo", "run-script.ps1")]
    expect(new SetupScriptService(root).resolveScript("win32")?.path).toBe(old[0])
    expect(new RunScriptService(root).resolveScript("win32")?.path).toBe(old[1])
    const own = [put(".cannonbolt", "setup-script.cmd"), put(".cannonbolt", "run-script.cmd")]
    expect(new SetupScriptService(root).resolveScript("win32")?.path).toBe(own[0])
    expect(new RunScriptService(root).resolveScript("win32")?.path).toBe(own[1])
  })
})

it("the leftover folders dialog names the folder they are in", () => {
  expect(dict["agentManager.orphans.helpIntro"]).toContain("{{folder}}")
  expect(worktreesFolder(["/repo/.cannonbolt/worktrees/a"])).toBe(".cannonbolt/worktrees")
  expect(worktreesFolder(["C:\\repo\\.kilo\\worktrees\\a"])).toBe(".kilo/worktrees")
})

it("the editor does not watch the worktrees", () => {
  expect(manifest.contributes.configurationDefaults["files.watcherExclude"]).toEqual({
    "**/.cannonbolt/worktrees/**": true,
    "**/.kilo/worktrees/**": true,
    "**/.kilocode/worktrees/**": true,
  })
})

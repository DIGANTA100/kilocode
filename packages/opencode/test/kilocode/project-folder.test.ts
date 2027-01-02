// kilocode_change - new file (CannonBolt): new projects keep CannonBolt's files in .cannonbolt, older ones in .kilo
import { describe, expect, test } from "bun:test"
import { mkdir } from "fs/promises"
import path from "path"
import { ProjectFolder } from "../../src/kilocode/project-folder"
import { ConfigProtection } from "../../src/kilocode/permission/config-paths"
import { projectDir } from "../../../kilo-vscode/src/agent-manager/constants"
import { tmpdir } from "../fixture/fixture"

const put = (...parts: string[]) => Bun.write(path.join(...parts), "{}")

describe("ProjectFolder", () => {
  test("names the same folder as the editor does", async () => {
    const cases: [files: string[], name: string][] = [
      [[], ".cannonbolt"],
      [[".kilo/kilo.jsonc"], ".cannonbolt"],
      [[".kilo/agent-manager.json"], ".kilo"],
      [[".kilo/worktrees/a/file"], ".kilo"],
      [[".kilocode/worktrees/a/file"], ".kilo"],
      [[".kilo/agent-manager.json", ".cannonbolt/rules/a.md"], ".kilo"],
      [[".kilo/agent-manager.json", ".cannonbolt/agent-manager.json"], ".cannonbolt"],
    ]
    for (const [files, name] of cases) {
      await using tmp = await tmpdir()
      for (const file of files) await put(tmp.path, file)
      expect(ProjectFolder.name(tmp.path), files.join()).toBe(name)
      expect(projectDir(tmp.path), files.join()).toBe(name)
    }
  })

  test("a worktree belongs to the folder it is in, and nothing outside gets in", () => {
    const root = path.resolve("/repo")
    const at = (...parts: string[]) => path.join(root, ...parts)
    expect(ProjectFolder.managed(root, at(".cannonbolt", "worktrees", "a"))).toBe(at(".cannonbolt", "worktrees"))
    expect(ProjectFolder.managed(root, at(".kilo", "worktrees", "a"))).toBe(at(".kilo", "worktrees"))
    for (const outside of [root, at(".kilo"), at(".kilo", "worktrees-evil", "a"), at(".kilo", "worktrees", "..", "..")])
      expect(ProjectFolder.managed(root, outside)).toBe(at(".cannonbolt", "worktrees"))
  })

  test("a plan stays where an older version saved it", async () => {
    await using tmp = await tmpdir()
    expect(ProjectFolder.plan(tmp.path, "1-a.md")).toBe(path.join(tmp.path, ".cannonbolt", "plans", "1-a.md"))
    await mkdir(path.join(tmp.path, ".kilo", "plans"), { recursive: true })
    await put(tmp.path, ".kilo", "plans", "1-a.md")
    expect(ProjectFolder.plan(tmp.path, "1-a.md")).toBe(path.join(tmp.path, ".kilo", "plans", "1-a.md"))
    expect(ProjectFolder.plan(tmp.path, "2-b.md")).toBe(path.join(tmp.path, ".cannonbolt", "plans", "2-b.md"))
  })
})

test("the agent asks before it changes what Agent Manager runs, and not for plans and specs", () => {
  for (const file of ["setup-script.ps1", "run-script.sh", "agent-manager.json", "rules/style.md", "commands/a.md"]) {
    expect(ConfigProtection.isRelative(`.cannonbolt/${file}`), file).toBe(true)
    expect(ConfigProtection.isRelative(`.kilo/${file}`), file).toBe(true)
  }
  expect(ConfigProtection.isRelative(".cannonbolt/plans/a.md")).toBe(false)
  expect(ConfigProtection.isRelative(".cannonbolt/specs/login/tasks.md")).toBe(false)
  expect(ConfigProtection.isRelative("src/cannonbolt/specs.ts")).toBe(false)
})

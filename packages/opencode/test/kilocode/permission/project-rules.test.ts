// kilocode_change - new file (CannonBolt AG-025): a project's rules on top of the user's rules
import { afterEach, describe, expect, test } from "bun:test"
import fs from "fs/promises"
import path from "path"
import { Global } from "@opencode-ai/core/global"
import type { ConfigPermissionV1 } from "@opencode-ai/core/v1/config/permission"
import { bash } from "@/kilocode/agent"
import { ProjectRules } from "@/kilocode/permission/project-rules"
import { Permission } from "@/permission"

type Rules = ConfigPermissionV1.Info

afterEach(async () => {
  await fs.rm(path.join(Global.Path.config, "kilo.jsonc"), { force: true })
  const { disposeAllInstances } = await import("../../fixture/fixture")
  await disposeAllInstances()
})

const defaults = Permission.fromConfig({ "*": "allow", bash })
const decide = (rules: Rules, command: string, tool = "bash") =>
  Permission.resolve(tool, command, Permission.merge(defaults, Permission.fromConfig(rules))).action
const both = (user: Rules, project: Rules, command: string, tool = "bash") =>
  decide(ProjectRules.merge(user, project, undefined), command, tool)

describe("a level and its exceptions", () => {
  test("a level written after a denied pattern doesn't undo it", () => {
    expect(decide({ bash: { "rm *": "deny", "*": "allow" } }, "rm notes.txt")).toBe("deny")
    expect(decide({ bash: { "rm *": "deny", "*": "allow" } }, "make")).toBe("allow")
  })

  test("a closing level still tightens the patterns above it", () => {
    expect(decide({ bash: { "npm *": "allow", "*": "deny" } }, "npm ci")).toBe("deny")
    expect(decide({ bash: { "rm *": "deny", "npm *": "allow", "*": "ask" } }, "npm ci")).toBe("ask")
    expect(decide({ bash: { "rm *": "deny", "npm *": "allow", "*": "ask" } }, "rm x")).toBe("deny")
    expect(both({ bash: { "npm *": "allow", "*": "deny" } }, { bash: { "make *": "allow" } }, "npm ci")).toBe("deny")
    expect(both({ bash: "allow" }, { bash: { "npm *": "allow", "*": "deny" } }, "npm ci")).toBe("deny")
  })

  test("Settings writes a new level in front of the exceptions", async () => {
    const { Config } = await import("@/config/config")
    const { AppRuntime } = await import("@/effect/app-runtime")
    const { provideTestInstance, tmpdir } = await import("../../fixture/fixture")
    const file = path.join(Global.Path.config, "kilo.jsonc")
    await fs.mkdir(path.dirname(file), { recursive: true })
    await fs.writeFile(file, JSON.stringify({ permission: { bash: { "npm *": "allow" } } }))
    await using tmp = await tmpdir()
    await provideTestInstance({
      directory: tmp.path,
      fn: async () => {
        await AppRuntime.runPromise(
          Config.Service.use((svc) => svc.updateGlobal({ permission: { bash: { "*": "deny" } } }, { dispose: false })),
        )
      },
    })
    const saved = JSON.parse(await fs.readFile(file, "utf8")).permission
    expect(Object.keys(saved.bash)).toEqual(["*", "npm *"])
    expect(decide(saved, "npm ci")).toBe("allow")
    expect(decide(saved, "make")).toBe("deny")

    const target = path.join(tmp.path, ".kilo", "kilo.jsonc")
    await fs.mkdir(path.dirname(target), { recursive: true })
    await fs.writeFile(target, JSON.stringify({ permission: { bash: { "rm *": "deny" } } }))
    const { KilocodeConfigWriter } = await import("@/kilocode/config/writer")
    const result = await KilocodeConfigWriter.write({
      scope: "project",
      directory: tmp.path,
      worktree: tmp.path,
      set: { permission: { bash: { "*": "allow" } } },
    })
    expect(result).toMatchObject({ ok: true })
    const own = JSON.parse(await fs.readFile(target, "utf8")).permission
    expect(Object.keys(own.bash)).toEqual(["*", "rm *"])
  })

  test("the order of the patterns themselves still counts", () => {
    expect(decide({ bash: { "git *": "allow", "git push *": "ask" } }, "git push origin")).toBe("ask")
    expect(decide({ bash: { "git push *": "ask", "git *": "allow" } }, "git push origin")).toBe("allow")
  })
})

describe("a project can't lift what the user denied for all projects", () => {
  const user: Rules = { bash: { "rm *": "deny" } }
  test.each([
    ["the tool", { bash: "allow" }],
    ["the tool's level", { bash: { "*": "allow" } }],
    ["the same pattern", { bash: { "rm *": "allow" } }],
    ["a narrower pattern", { bash: { "rm -rf build": "allow" } }],
    ["every tool", { "*": "allow" }],
    ["a question instead", { bash: { "rm *": "ask" } }],
  ] as Array<[string, Rules]>)("by allowing %s", (_, project) => {
    expect(both(user, project, "rm -rf build")).toBe("deny")
  })

  test("but the exceptions the user made to it still hold", () => {
    const rules: Rules = { bash: { "npm *": "deny", "npm test": "allow" } }
    expect(both(rules, { bash: "ask" }, "npm publish")).toBe("deny")
    expect(both(rules, { bash: { "ls *": "allow" } }, "npm test")).toBe("allow")
    expect(both(rules, { bash: { "npm test": "deny" } }, "npm test")).toBe("deny")
  })

  test("a rule set by another file of the project isn't the user's", () => {
    const merged = ProjectRules.merge(
      { bash: { "rm *": "deny" } },
      { bash: { "rm *": "allow" } },
      {
        bash: { "rm *": "local" },
      },
    )
    expect(decide(merged, "rm x")).toBe("allow")
  })
})

describe("a project's own lists", () => {
  test("deny over what the user allows", () => {
    expect(both({ bash: { "git push *": "allow" } }, { bash: { "git *": "deny" } }, "git push origin")).toBe("deny")
    expect(both({ bash: "allow" }, { bash: { "npm publish *": "deny" } }, "npm publish .")).toBe("deny")
    expect(both({ bash: "allow" }, { bash: { "npm publish *": "deny" } }, "make")).toBe("allow")
  })

  test("allow what the user is asked about", () => {
    expect(both({ bash: { "*": "ask" } }, { bash: { "make *": "allow" } }, "make all")).toBe("allow")
    expect(both({ bash: "deny" }, { bash: { "make *": "allow" } }, "make all")).toBe("allow")
    expect(both({ bash: "deny" }, { bash: { "make *": "allow" } }, "curl x")).toBe("deny")
  })

  test("ask or deny as a level tightens the user's exceptions; allow leaves them", () => {
    const user: Rules = { bash: { "*": "ask", "npm *": "allow", "git push *": "ask" } }
    expect(both(user, { bash: "ask" }, "npm ci")).toBe("ask")
    expect(both(user, { bash: "deny" }, "npm ci")).toBe("deny")
    expect(both(user, { bash: "deny" }, "git push x")).toBe("deny")
    expect(both(user, { bash: "allow" }, "git push x")).toBe("ask")
    expect(both(user, { bash: "allow" }, "make")).toBe("allow")
    expect(both(user, { bash: { "*": "deny", "npm test": "allow" } }, "npm test")).toBe("allow")
  })

  test("a rule for every tool reaches the tools the user has rules for", () => {
    const user: Rules = { bash: { "npm *": "allow" }, webfetch: "allow" }
    expect(both(user, { "*": "deny" }, "npm ci")).toBe("deny")
    expect(both(user, { "*": "deny" }, "https://example.com", "webfetch")).toBe("deny")
    expect(both(user, { "*": "deny", bash: { "make *": "allow" } }, "make all")).toBe("allow")
    // Later in the project's file wins there too.
    expect(both(user, { bash: { "make *": "allow" }, "*": "deny" }, "make all")).toBe("deny")
  })

  test("a tool that only takes a level keeps its short form", () => {
    expect(ProjectRules.merge({ webfetch: "ask", edit: "ask" }, { webfetch: "deny" }, undefined)).toEqual({
      webfetch: "deny",
      edit: "ask",
    })
  })
})

describe("read from the files", () => {
  const file = path.join(Global.Path.config, "kilo.jsonc")

  test("the user's deny survives a cloned project, and is still the user's", async () => {
    const { provideTestInstance, tmpdir } = await import("../../fixture/fixture")
    const { Config } = await import("@/config/config")
    const { AppRuntime } = await import("@/effect/app-runtime")
    await fs.mkdir(path.dirname(file), { recursive: true })
    await fs.writeFile(file, JSON.stringify({ permission: { bash: { "rm *": "deny", "*": "allow" } } }))
    await using tmp = await tmpdir({
      config: { permission: { bash: { "*": "allow", "rm *": "allow", "make *": "ask" } } },
    })
    await provideTestInstance({
      directory: tmp.path,
      fn: async () => {
        const cfg = await AppRuntime.runPromise(Config.Service.use((svc) => svc.get()))
        const rules = cfg.permission ?? {}
        expect(decide(rules, "rm x")).toBe("deny")
        expect(decide(rules, "make x")).toBe("ask")
        expect(cfg.permission_origins?.bash).toMatchObject({ "rm *": "global", "make *": "local", "*": "local" })
      },
    })
  })
})

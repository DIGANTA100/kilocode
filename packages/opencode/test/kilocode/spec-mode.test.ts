// kilocode_change - new file (CannonBolt AG-023): the built-in Spec mode, what it may write, and when a spec is ready
import { afterEach, describe, expect, test } from "bun:test"
import path from "path"
import { Effect, ManagedRuntime } from "effect"
import type { ConfigV1 } from "@opencode-ai/core/v1/config/config"
import { LayerNode } from "@opencode-ai/core/effect/layer-node"
import { SessionProjector } from "@opencode-ai/core/session/projector"
import { Agent } from "../../src/agent/agent"
import { Permission } from "../../src/permission"
import { KiloModeReminders } from "../../src/kilocode/session/mode-reminders"
import { KiloSessionPrompt } from "../../src/kilocode/session/prompt"
import { KiloSpec } from "../../src/kilocode/spec"
import { MessageID } from "../../src/session/schema"
import { Session } from "../../src/session/session"
import { PlanExitTool } from "../../src/tool/plan"
import { Tool } from "../../src/tool/tool"
import { Truncate } from "../../src/tool/truncate"
import { disposeAllInstances, provideTestInstance, tmpdir } from "../fixture/fixture"

const rt = ManagedRuntime.make(
  LayerNode.compile(LayerNode.group([Agent.node, Session.node, SessionProjector.node, Truncate.node])),
)

afterEach(async () => {
  await disposeAllInstances()
})

async function agents(config: Partial<ConfigV1.Info> = {}) {
  await using tmp = await tmpdir({ git: true, config })
  return provideTestInstance({
    directory: tmp.path,
    fn: () => rt.runPromise(Agent.Service.use((svc) => svc.list())),
  })
}

async function spec(config?: Partial<ConfigV1.Info>) {
  const item = (await agents(config)).find((agent) => agent.name === "spec")
  if (!item) throw new Error("no spec agent")
  return item
}

const file = (name: string) => path.join(".cannonbolt", "specs", "csv-export", name)
const edit = (agent: Agent.Info, target: string) => Permission.evaluate("edit", target, agent.permission).action

const TASKS = "# Tasks\n\n- [x] 1. Add the **writer** (R1)\n  - Check: `bun test`\n- [ ] 2. Add the button (R2)\n"

async function write(root: string, files: Record<string, string>) {
  for (const [name, text] of Object.entries(files)) await Bun.write(path.join(root, file(name)), text)
}

describe("Spec mode", () => {
  test("is a built-in mode with its own prompt", async () => {
    const item = await spec()
    expect(item).toMatchObject({ mode: "primary", native: true })
    expect(item.description).toContain("task list")
    for (const name of KiloSpec.FILES) expect(item.prompt).toContain(`\`${name}\``)
  })

  for (const [label, config] of [
    ["a default install", {}],
    ["allow everything", { permission: { "*": { "*": "allow" } } }],
    ["an edit allow for the mode", { agent: { spec: { permission: { edit: "allow" } } } }],
  ] as const) {
    test(`may write the three spec files and nothing else under ${label}`, async () => {
      const item = await spec(config as never)
      for (const name of KiloSpec.FILES) {
        expect(edit(item, file(name))).toBe("allow")
        expect(edit(item, path.join("packages", "web", file(name)))).toBe("allow")
      }
      for (const target of [
        "src/index.ts",
        file("notes.md"),
        path.join(".cannonbolt", "rules", "tasks.md"),
        path.join(".kilo", "plans", "tasks.md"),
        path.join("docs", "requirements.md"),
      ])
        expect(edit(item, target)).toBe("deny")
      expect(Permission.evaluate("bash", "rm -rf build", item.permission).action).toBe("deny")
      expect(Permission.evaluate("write", "*", item.permission).action).toBe("deny")
      expect(Permission.evaluate("agent_manager", "start", item.permission).action).toBe("deny")
      expect(Permission.evaluate("task", "general", item.permission).action).toBe("deny")
      for (const tool of ["read", "grep", "question", "plan_exit", "open_plan"])
        expect(Permission.evaluate(tool, "src/index.ts", item.permission).action).toBe("allow")
    })
  }

  test("its refusals name only the spec files", async () => {
    const rules = (await spec()).permission.filter((rule) => rule.permission === "edit" && rule.action === "allow")
    expect(rules.length).toBeGreaterThan(0)
    for (const rule of rules) expect(rule.pattern).toContain(path.join(".cannonbolt", "specs"))
  })

  test("an always-allow answered in another mode does not widen it in the same session", async () => {
    const item = await spec()
    const session = {
      permission: [
        { permission: "edit", pattern: "*", action: "allow" as const },
        { permission: "bash", pattern: "*", action: "allow" as const },
      ],
    }
    const { ruleset, hardRuleset } = KiloSessionPrompt.buildAskRuleset({ agent: item, session })
    expect(Permission.evaluate("edit", "src/index.ts", ruleset).action).toBe("deny")
    expect(Permission.evaluate("bash", "rm -rf build", ruleset).action).toBe("deny")
    expect(Permission.evaluate("edit", file("tasks.md"), ruleset).action).toBe("allow")
    expect(hardRuleset).toBeDefined()
  })

  test("a prompt override keeps the built-in mode and its limits", async () => {
    const item = await spec({ agent: { spec: { prompt: "Write shorter specs." } } })
    expect(item).toMatchObject({ native: true, prompt: "Write shorter specs." })
    expect(edit(item, "src/index.ts")).toBe("deny")
  })

  test("a custom agent called spec replaces it", async () => {
    const item = await spec({ agent: { spec: { prompt: "Write RSpec tests.", mode: "primary" } } })
    expect(item).toMatchObject({ native: false, prompt: "Write RSpec tests." })
    expect(edit(item, "spec/user_spec.rb")).toBe("allow")
    const session = { permission: [{ permission: "bash", pattern: "rspec", action: "allow" as const }] }
    expect(KiloSessionPrompt.guardPermissions({ agent: item, session })).toEqual(session.permission)
    expect(KiloSessionPrompt.hardPermissions({ agent: item })).toBeUndefined()
  })

  test("the switch reminder says it may write the spec files", async () => {
    const text = KiloModeReminders.transition({ current: await spec(), prior: "code" })
    expect(text).toContain("may write only the spec files")
    expect(text).not.toContain("cannot modify files")
  })
})

describe("KiloSpec", () => {
  test("reads top-level tasks and skips details and code blocks", () => {
    const text = `${TASKS}  - [ ] a detail\n\n\`\`\`md\n- [ ] an example\n\`\`\`\n* [X] 3. Document it\r\n- [ ]\n- plain\n`
    expect(KiloSpec.todos(text)).toEqual([
      { content: "1. Add the writer (R1)", status: "completed", priority: "medium" },
      { content: "2. Add the button (R2)", status: "pending", priority: "medium" },
      { content: "3. Document it", status: "completed", priority: "medium" },
    ])
  })

  test("finds the spec folder of a file, with either separator", () => {
    expect(KiloSpec.folder("/repo/.cannonbolt/specs/csv/tasks.md")).toBe("/repo/.cannonbolt/specs/csv")
    if (process.platform === "win32")
      expect(KiloSpec.folder("C:\\repo\\.cannonbolt\\specs\\csv\\tasks.md")).toBe("C:\\repo\\.cannonbolt\\specs\\csv")
    for (const other of [undefined, "/repo/.kilo/plans/a.md", "/repo/.cannonbolt/specs/tasks.md", "tasks.md"])
      expect(KiloSpec.folder(other)).toBeUndefined()
  })
})

describe("plan_exit in Spec mode", () => {
  async function exit(input: { files: Record<string, string>; path?: string; agent?: string }) {
    await using tmp = await tmpdir({ git: true })
    return provideTestInstance({
      directory: tmp.path,
      fn: async () => {
        await write(tmp.path, input.files)
        const session = await rt.runPromise(Session.Service.use((svc) => svc.create({})))
        const tool = await rt.runPromise(Effect.flatMap(PlanExitTool, Tool.init))
        const run = rt.runPromise(
          tool.execute(
            { path: input.path },
            {
              sessionID: session.id,
              messageID: MessageID.make("msg_spec_exit"),
              agent: input.agent ?? "spec",
              abort: AbortSignal.any([]),
              messages: [],
              metadata: () => Effect.void,
              ask: () => Effect.void,
            },
          ),
        )
        return run.then(
          (result) => ({ title: result.title, plan: result.metadata.plan as string, error: "" }),
          (error) => ({ title: "", plan: "", error: String(error) }),
        )
      },
    })
  }
  const full = { "requirements.md": "R1", "design.md": "How", "tasks.md": TASKS }

  test("accepts a complete spec, by its task list or any of its files", async () => {
    for (const name of KiloSpec.FILES) {
      const result = await exit({ files: full, path: `.cannonbolt/specs/csv-export/${name}` })
      expect(result.title).toBe("Spec complete")
      expect(result.plan).toBe(file("tasks.md"))
    }
  })

  test("refuses an unfinished spec and names what is missing", async () => {
    const target = ".cannonbolt/specs/csv-export/tasks.md"
    const partial = await exit({ files: { "tasks.md": TASKS, "design.md": "  \n" }, path: target })
    expect(partial.error).toContain("requirements.md is missing or empty; design.md is missing or empty")
    const plain = await exit({ files: { ...full, "tasks.md": "1. Do it" }, path: target })
    expect(plain.error).toContain("has no tasks")
  })

  test("asks for the path when it is left out or is not a spec", async () => {
    for (const target of [undefined, "src/tasks.md", "../.cannonbolt/specs/csv-export/tasks.md"])
      expect((await exit({ files: full, path: target })).error).toContain(".cannonbolt/specs/<name>/tasks.md")
  })
})

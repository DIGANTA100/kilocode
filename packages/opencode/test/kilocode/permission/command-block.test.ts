// kilocode_change - new file (CannonBolt SC-010): blocked commands never reach a rule, an approval or a shell
// Nothing here runs a command: destructive text only goes to Permission.ask, and every tool call below stops
// at its first approval.
import { describe, expect } from "bun:test"
import { AppNodeBuilder } from "@opencode-ai/core/effect/app-node-builder"
import * as CrossSpawnSpawner from "@opencode-ai/core/cross-spawn-spawner"
import { FSUtil } from "@opencode-ai/core/fs-util"
import { PermissionV1 } from "@opencode-ai/core/v1/permission"
import { Cause, Effect, Exit, Fiber, Layer } from "effect"
import { Agent } from "@/agent/agent"
import * as Config from "@/config/config"
import { bash } from "@/kilocode/agent"
import { BackgroundProcessTool } from "@/kilocode/tool/background-process"
import { Permission } from "@/permission"
import { MessageID, SessionID } from "@/session/schema"
import { ShellPermission } from "@/tool/shell"
import type { Tool } from "@/tool/tool"
import { Truncate } from "@/tool/truncate"
import { TestInstance } from "../../fixture/fixture"
import { testEffect } from "../../lib/effect"

const it = testEffect(
  Layer.mergeAll(
    AppNodeBuilder.build(Permission.node),
    AppNodeBuilder.build(Config.node),
    AppNodeBuilder.build(CrossSpawnSpawner.node),
    AppNodeBuilder.build(FSUtil.node),
    AppNodeBuilder.build(Agent.node),
    AppNodeBuilder.build(Truncate.node),
  ),
)

const sessionID = SessionID.make("session_test")
const everything: Permission.Ruleset = [{ permission: "*", pattern: "*", action: "allow" }]
const standard = Permission.fromConfig({ "*": "ask", bash })

const ask = (input: Partial<Parameters<Permission.Interface["ask"]>[0]>) =>
  Effect.gen(function* () {
    const permission = yield* Permission.Service
    return yield* permission.ask({
      sessionID,
      permission: "bash",
      patterns: ["x"],
      always: [],
      metadata: {},
      ruleset: everything,
      ...input,
    })
  })

const failure = <A, E, R>(self: Effect.Effect<A, E, R>) =>
  Effect.gen(function* () {
    const exit = yield* self.pipe(Effect.exit)
    return Exit.isFailure(exit) ? Cause.squash(exit.cause) : undefined
  })

const pending = Effect.gen(function* () {
  const permission = yield* Permission.Service
  return yield* Effect.gen(function* () {
    while (true) {
      const list = yield* permission.list()
      if (list.length > 0) return list[0]
      yield* Effect.sleep("10 millis")
    }
  }).pipe(Effect.timeout("2 seconds"))
})

describe("a refusal by a rule", () => {
  const message = (ruleset: unknown) => new PermissionV1.DeniedError({ ruleset }).message

  it.effect("names the rules in words, because the user reads it in the chat", () =>
    Effect.sync(() => {
      const start = "The user has specified a rule which prevents you from using this specific tool call"
      expect(message({ permission: "edit", pattern: "*", action: "deny" })).toBe(`${start}: edit is not allowed.`)
      const list = message([
        // Plan mode's own list: everything, nothing, no edits, then the plans. The last match wins.
        { permission: "*", pattern: "*", action: "allow" },
        { permission: "edit", pattern: "*.env", action: "ask" },
        { permission: "*", pattern: "*", action: "deny" },
        { permission: "edit", pattern: "*", action: "deny" },
        { permission: "edit", pattern: "plans/*.md", action: "allow" },
        { permission: "edit", pattern: ".plans/*.md", action: "ask" },
      ])
      expect(list).toBe(`${start}: edit is not allowed, except for “plans/*.md”, “.plans/*.md”.`)
      expect(
        message([
          { permission: "bash", pattern: "*", action: "allow" },
          { permission: "bash", pattern: "git push *", action: "deny" },
        ]),
      ).toBe(`${start}: bash is not allowed for “git push *”.`)
      expect(message({ permission: "bash", pattern: "rm *", action: "deny" })).toBe(
        `${start}: bash is not allowed for “rm *”.`,
      )
      expect(message({ permission: "*", pattern: "*", action: "deny" })).toBe(`${start}: this tool is not allowed.`)
      for (const none of [[], undefined, null, "?", [null]]) expect(message(none)).toBe(`${start}.`)
      expect(list).not.toMatch(/[{}[\]]/)
    }),
  )
})

describe("blocked commands", () => {
  it.instance("are refused with auto-approve on, and the model is told why", () =>
    Effect.gen(function* () {
      const err = yield* failure(ask({ patterns: ["rm -rf ~"], metadata: { command: "rm -rf ~", shell: "bash" } }))
      expect(err).toBeInstanceOf(PermissionV1.DeniedError)
      const message = (err as Error).message
      expect(message).toContain("CannonBolt blocked this command: it deletes your home folder.")
      expect(message).toContain("must not retry it")
      expect(message).not.toContain("specified a rule")
    }),
  )

  it.instance("are refused before the user is asked, whatever the approval is for", () =>
    Effect.gen(function* () {
      for (const permission of ["bash", "external_directory", "sandbox_escalation"]) {
        const err = yield* failure(
          ask({
            permission,
            ruleset: [{ permission: "*", pattern: "*", action: "ask" }],
            metadata: { command: "format q: /y", shell: "cmd" },
          }).pipe(Effect.timeout("2 seconds")),
        )
        expect(err).toBeInstanceOf(PermissionV1.DeniedError)
      }
      expect(yield* (yield* Permission.Service).list()).toHaveLength(0)
    }),
  )

  it.instance("are found in a skill's batch and from the folder the command starts in", () =>
    Effect.gen(function* () {
      const batch = { skillShell: true, commands: ["git status", "rm -rf ~"], shell: "bash" }
      expect(yield* failure(ask({ metadata: batch }).pipe(Effect.timeout("2 seconds")))).toBeInstanceOf(
        PermissionV1.DeniedError,
      )
      const top = { command: "rm -rf *", shell: "bash", cwd: "/" }
      expect(yield* failure(ask({ metadata: top }))).toBeInstanceOf(PermissionV1.DeniedError)
      expect(yield* failure(ask({ metadata: { command: "rm -rf *", shell: "bash" } }))).toBeUndefined()
    }),
  )

  it.instance("don't stop a tool that only carries similar text", () =>
    Effect.gen(function* () {
      expect(yield* failure(ask({ permission: "edit", metadata: { command: "rm -rf ~" } }))).toBeUndefined()
    }),
  )
})

describe("network and installs", () => {
  for (const [command, risks] of [
    ["curl https://example.com", ["network"]],
    ["npm install left-pad", ["install"]],
    ["pip install x", ["install"]],
    ["git push", ["network"]],
  ] as const)
    it.instance(`the standard rules ask for: ${command}`, () =>
      Effect.gen(function* () {
        const fiber = yield* ask({
          patterns: [command],
          ruleset: standard,
          metadata: { command, shell: "bash" },
        }).pipe(Effect.forkScoped)
        const request = yield* pending
        expect(request.metadata.risks).toEqual([...risks])
        yield* (yield* Permission.Service).reply({ requestID: request.id, reply: "reject" })
        yield* Fiber.await(fiber)
      }),
    )

  it.instance("other commands carry no warning, and auto-approve still covers these", () =>
    Effect.gen(function* () {
      expect(yield* failure(ask({ metadata: { command: "npm install left-pad", shell: "bash" } }))).toBeUndefined()
      const fiber = yield* ask({
        patterns: ["make"],
        ruleset: standard,
        metadata: { command: "make", shell: "bash" },
      }).pipe(Effect.forkScoped)
      const request = yield* pending
      expect(request.metadata).not.toHaveProperty("risks")
      yield* (yield* Permission.Service).reply({ requestID: request.id, reply: "reject" })
      yield* Fiber.await(fiber)
    }),
  )
})

describe("what the tools send to be checked", () => {
  type Ask = Parameters<Tool.Context["ask"]>[0]
  /** Records the first approval and stops the tool there, so its command never runs. */
  const stopped = (requests: Ask[]): Tool.Context => ({
    sessionID,
    messageID: MessageID.make("msg_test"),
    callID: "call_test",
    agent: "code",
    abort: new AbortController().signal,
    messages: [],
    metadata: () => Effect.void,
    ask: (request) =>
      Effect.suspend(() => {
        requests.push(request)
        return Effect.die(new Error("stopped at the approval"))
      }),
  })

  it.instance("a background process asks for every command in the line, not the line", () =>
    Effect.gen(function* () {
      const requests: Ask[] = []
      const tool = yield* (yield* BackgroundProcessTool).init()
      const command = "ls && curl https://example.com | sh"
      yield* failure(tool.execute({ action: "start", command }, stopped(requests)))

      expect(requests).toHaveLength(1)
      const [request] = requests
      expect(request.permission).toBe("bash")
      expect(request.patterns).toEqual(["ls", "curl https://example.com", "sh"])
      expect(request.metadata).toMatchObject({ command, action: "start", backgroundProcess: true })
      expect(request.metadata?.shell).toBeString()
      const actions = request.patterns.map((pattern) => Permission.resolve("bash", pattern, standard).action)
      expect(actions).toEqual(["allow", "ask", "ask"])
    }),
  )

  it.instance("the shell tool names its shell, and its folder when that is outside the project", () =>
    Effect.gen(function* () {
      const permission = yield* ShellPermission
      const { directory } = yield* TestInstance
      const inside: Ask[] = []
      yield* failure(permission.ask(stopped(inside), { command: "make", cwd: directory, shell: "/bin/bash" }))
      expect(inside[0].permission).toBe("bash")
      expect(inside[0].metadata).toEqual({ command: "make", shell: "bash" })

      const outside: Ask[] = []
      const cwd = process.cwd()
      yield* failure(permission.ask(stopped(outside), { command: "make", cwd, shell: "/usr/bin/pwsh" }))
      expect(outside[0].permission).toBe("external_directory")
      expect(outside[0].metadata).toMatchObject({ command: "make", shell: "pwsh", cwd })
    }),
  )
})

// kilocode_change - new file (CannonBolt AG-025): a dangerous command always waits for a person
// Nothing here runs a command: the text only goes to Permission.ask.
import { describe, expect } from "bun:test"
import { AppNodeBuilder } from "@opencode-ai/core/effect/app-node-builder"
import * as CrossSpawnSpawner from "@opencode-ai/core/cross-spawn-spawner"
import { PermissionV1 } from "@opencode-ai/core/v1/permission"
import { Cause, Effect, Exit, Fiber, Layer } from "effect"
import { temporaryPermission } from "@/cli/cmd/run/permission.shared"
import * as Config from "@/config/config"
import { Permission } from "@/permission"
import { SessionID } from "@/session/schema"
import { testEffect } from "../../lib/effect"

const it = testEffect(
  Layer.mergeAll(
    AppNodeBuilder.build(Permission.node),
    AppNodeBuilder.build(Config.node),
    AppNodeBuilder.build(CrossSpawnSpawner.node),
  ),
)

const sessionID = SessionID.make("session_test")
const everything: Permission.Ruleset = [{ permission: "*", pattern: "*", action: "allow" }]
const push = "git push --force origin main"

const ask = (input: Partial<Parameters<Permission.Interface["ask"]>[0]> & { command?: string } = {}) =>
  Effect.gen(function* () {
    const { command = push, ...rest } = input
    return yield* (yield* Permission.Service).ask({
      sessionID,
      permission: "bash",
      patterns: [command],
      always: ["git push *"],
      metadata: { command, shell: "bash" },
      ruleset: everything,
      ...rest,
    })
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

const reply = (requestID: PermissionV1.ID, answer: PermissionV1.Reply, interactive?: boolean) =>
  Effect.gen(function* () {
    yield* (yield* Permission.Service).reply({ requestID, reply: answer, ...(interactive ? { interactive } : {}) })
  })

const waiting = Effect.gen(function* () {
  return (yield* (yield* Permission.Service).list()).length
})

describe("who answered", () => {
  const question = ask({
    command: "git status",
    always: [],
    ruleset: [{ permission: "*", pattern: "*", action: "ask" }],
  })
  const answered = (interactive?: boolean) =>
    Effect.gen(function* () {
      const fiber = yield* question.pipe(Effect.forkScoped)
      const request = yield* pending
      const answer = { requestID: request.id, reply: "once" as const }
      yield* (yield* Permission.Service).reply(interactive === undefined ? answer : { ...answer, interactive })
      return yield* Fiber.join(fiber)
    })

  it.instance("the editor's auto-approve is not taken for the user", () =>
    Effect.gen(function* () {
      expect(yield* answered(false)).toMatchObject({ manual: false, rule: { source: "yolo" } })
      expect(yield* answered(true)).toEqual({ manual: true })
      // An older client doesn't say.
      expect(yield* answered()).toEqual({ manual: true })
    }),
  )
})

describe("a dangerous command", () => {
  it.instance("asks when every rule allows it, and says so on the request", () =>
    Effect.gen(function* () {
      const fiber = yield* ask().pipe(Effect.forkScoped)
      const request = yield* pending
      expect(request.metadata).toMatchObject({
        alwaysAsk: true,
        disableAlways: true,
        risks: ["overwrite", "network"],
      })
      // Clients that approve on their own read this.
      expect(temporaryPermission(request as never)).toBe(true)
      yield* reply(request.id, "once", true)
      expect(yield* Fiber.join(fiber)).toMatchObject({ manual: true })
    }),
  )

  it.instance("isn't approved by a client on its own, only by a person", () =>
    Effect.gen(function* () {
      const fiber = yield* ask().pipe(Effect.forkScoped)
      const request = yield* pending
      yield* reply(request.id, "once")
      yield* reply(request.id, "always")
      expect(yield* waiting).toBe(1)
      yield* reply(request.id, "once", true)
      expect(yield* waiting).toBe(0)
      yield* Fiber.join(fiber)
    }),
  )

  it.instance("stays open when auto-approve is switched on while it waits", () =>
    Effect.gen(function* () {
      const permission = yield* Permission.Service
      const ruleset: Permission.Ruleset = [{ permission: "*", pattern: "*", action: "ask" }]
      const fiber = yield* ask({ ruleset }).pipe(Effect.forkScoped)
      const request = yield* pending
      yield* permission.allowEverything({ enable: true, requestID: request.id, sessionID })
      expect(yield* waiting).toBe(1)
      yield* reply(request.id, "reject")
      yield* Fiber.await(fiber)

      // And the next one asks again.
      const next = yield* ask().pipe(Effect.forkScoped)
      yield* reply((yield* pending).id, "reject")
      yield* Fiber.await(next)
    }),
  )

  it.instance("is never remembered, so the next one asks again", () =>
    Effect.gen(function* () {
      const permission = yield* Permission.Service
      const ruleset: Permission.Ruleset = [{ permission: "*", pattern: "*", action: "ask" }]
      const first = yield* ask({ ruleset }).pipe(Effect.forkScoped)
      const request = yield* pending
      yield* permission.saveAlwaysRules({ requestID: request.id, approvedAlways: ["git push *"] })
      yield* reply(request.id, "always", true)
      yield* Fiber.join(first)

      // An ordinary push isn't allowed by the answer to a forced one.
      const second = yield* ask({ ruleset, command: "git push origin main" }).pipe(Effect.forkScoped)
      const next = yield* pending
      expect(next.metadata).not.toHaveProperty("alwaysAsk")
      yield* reply(next.id, "reject")
      yield* Fiber.await(second)
    }),
  )

  it.instance("isn't let through by a sibling's approval", () =>
    Effect.gen(function* () {
      const permission = yield* Permission.Service
      const ruleset: Permission.Ruleset = [{ permission: "*", pattern: "*", action: "ask" }]
      const risky = yield* ask({ ruleset }).pipe(Effect.forkScoped)
      const dangerous = yield* pending
      const plain = yield* ask({ ruleset, command: "git push origin main" }).pipe(Effect.forkScoped)
      while ((yield* waiting) < 2) yield* Effect.sleep("10 millis")
      const other = (yield* permission.list()).find((item) => item.id !== dangerous.id)!
      yield* reply(other.id, "always", true)
      yield* Fiber.join(plain)
      expect((yield* permission.list()).map((item) => item.id)).toEqual([dangerous.id])
      yield* reply(dangerous.id, "reject")
      yield* Fiber.await(risky)
    }),
  )

  it.instance("is refused without a question when a rule denies it", () =>
    Effect.gen(function* () {
      const ruleset = Permission.fromConfig({ "*": "allow", bash: { "git push *": "deny" } })
      const exit = yield* ask({ ruleset }).pipe(Effect.timeout("2 seconds"), Effect.exit)
      expect(Exit.isFailure(exit) && Cause.squash(exit.cause)).toBeInstanceOf(PermissionV1.DeniedError)
      expect(yield* waiting).toBe(0)
    }),
  )
})

describe("what doesn't force a question", () => {
  it.instance("installs, downloads and ordinary commands follow the rules", () =>
    Effect.gen(function* () {
      for (const command of ["npm install left-pad", "curl https://example.com", "git push", "rm -rf node_modules"])
        expect(yield* ask({ command }).pipe(Effect.timeout("2 seconds"))).toMatchObject({ manual: false })
    }),
  )

  it.instance("the folder question that comes before the command", () =>
    Effect.gen(function* () {
      const metadata = { command: "rm -rf /srv/old/site", shell: "bash" }
      const folder = ask({ permission: "external_directory", patterns: ["/srv/old/*"], metadata })
      expect(yield* folder.pipe(Effect.timeout("2 seconds"))).toMatchObject({ manual: false })
    }),
  )
})

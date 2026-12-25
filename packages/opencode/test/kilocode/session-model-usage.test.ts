import { LayerNode } from "@opencode-ai/core/effect/layer-node"
import { SessionProjector } from "@opencode-ai/core/session/projector"
import { describe, expect } from "bun:test"
import { Effect } from "effect"
import { ModelUsage } from "@/kilocode/session/model-usage"
import { ProjectTable } from "@opencode-ai/core/project/sql"
import { ProjectV2 } from "@opencode-ai/core/project"
import { MessageV2 } from "@/session/message-v2"
import { Session } from "@/session/session"
import { SessionTable } from "@opencode-ai/core/session/sql"
import { MessageID, PartID, SessionID } from "@/session/schema"
import { ProviderV2 } from "@opencode-ai/core/provider"
import { ModelV2 } from "@opencode-ai/core/model"
import { AbsolutePath } from "@opencode-ai/core/schema"
import { Database } from "@opencode-ai/core/database/database"
import { eq, sql } from "drizzle-orm"
import { TestInstance } from "../fixture/fixture"
import { testEffect } from "../lib/effect"

const it = testEffect(LayerNode.compile(LayerNode.group([Session.node, SessionProjector.node, Database.node])))

const ref = (providerID: string, modelID: string) => ({
  providerID: ProviderV2.ID.make(providerID),
  modelID: ModelV2.ID.make(modelID),
})

const seed = Effect.fn("ModelUsageTest.seed")(function* (sessionID: SessionID, model: ReturnType<typeof ref>) {
  const sessions = yield* Session.Service
  const user = yield* sessions.updateMessage({
    id: MessageID.ascending(),
    role: "user",
    sessionID,
    agent: "build",
    model,
    time: { created: Date.now() },
  })
  return yield* sessions.updateMessage({
    id: MessageID.ascending(),
    role: "assistant",
    parentID: user.id,
    sessionID,
    mode: "build",
    agent: "build",
    cost: 99,
    path: { cwd: "/tmp", root: "/tmp" },
    tokens: { input: 0, output: 0, reasoning: 0, cache: { read: 0, write: 0 } },
    modelID: model.modelID,
    providerID: model.providerID,
    time: { created: Date.now() },
  } satisfies MessageV2.Assistant)
})

const step = Effect.fn("ModelUsageTest.step")(function* (input: {
  sessionID: SessionID
  messageID: MessageID
  model?: ReturnType<typeof ref>
  cost: number
  tokens: MessageV2.StepFinishPart["tokens"]
}) {
  const sessions = yield* Session.Service
  yield* sessions.updatePart({
    id: PartID.ascending(),
    messageID: input.messageID,
    sessionID: input.sessionID,
    type: "step-finish",
    reason: "stop",
    model: input.model,
    cost: input.cost,
    tokens: input.tokens,
  })
})

describe("session model usage", () => {
  it.instance("aggregates direct step usage by model across the top-level session tree", () =>
    Effect.gen(function* () {
      const sessions = yield* Session.Service
      const test = yield* TestInstance
      const root = yield* sessions.create({ title: "root" })
      const child = yield* sessions.create({ title: "child", parentID: root.id })
      const sibling = yield* sessions.create({ title: "sibling", parentID: root.id })
      const unrelated = yield* sessions.create({ title: "unrelated" })
      const auto = ref("kilo", "kilo-auto/efficient")
      const routed = ref("kilo", "openai/gpt-5")
      const direct = ref("google", "gemini-pro")

      const rootMessage = yield* seed(root.id, auto)
      yield* step({
        sessionID: root.id,
        messageID: rootMessage.id,
        model: routed,
        cost: 0.25,
        tokens: { input: 100, output: 20, reasoning: 5, cache: { read: 200, write: 10 } },
      })

      const childMessage = yield* seed(child.id, direct)
      yield* step({
        sessionID: child.id,
        messageID: childMessage.id,
        cost: 0.75,
        tokens: { input: 200, output: 40, reasoning: 15, cache: { read: 400, write: 30 } },
      })

      const siblingMessage = yield* seed(sibling.id, direct)
      yield* step({
        sessionID: sibling.id,
        messageID: siblingMessage.id,
        cost: 0.125,
        tokens: { input: 50, output: 10, reasoning: 0, cache: { read: 100, write: 5 } },
      })

      const unrelatedMessage = yield* seed(unrelated.id, ref("test", "excluded"))
      yield* step({
        sessionID: unrelated.id,
        messageID: unrelatedMessage.id,
        cost: 9,
        tokens: { input: 9_000, output: 9_000, reasoning: 9_000, cache: { read: 9_000, write: 9_000 } },
      })

      const project = ProjectV2.ID.make("legacy-project")
      const { db } = yield* Database.Service
      yield* db.insert(ProjectTable).values({
        id: project,
        worktree: AbsolutePath.make(test.directory),
        vcs: "git",
        time_created: Date.now(),
        time_updated: Date.now(),
        sandboxes: [],
      })
      yield* Effect.forEach([root, child, sibling], (session) =>
        db.update(SessionTable).set({ project_id: project }).where(eq(SessionTable.id, session.id)),
      )

      expect(yield* ModelUsage.get(child.id)).toEqual({
        sessionIDs: [root.id, sibling.id, child.id].sort(),
        sessionCost: 0.75,
        totals: {
          steps: 3,
          cost: 1.125,
          tokens: { input: 350, output: 70, reasoning: 20, cache: { read: 700, write: 45 } },
        },
        models: [
          {
            ...direct,
            steps: 2,
            cost: 0.875,
            tokens: { input: 250, output: 50, reasoning: 15, cache: { read: 500, write: 35 } },
          },
          {
            ...routed,
            steps: 1,
            cost: 0.25,
            tokens: { input: 100, output: 20, reasoning: 5, cache: { read: 200, write: 10 } },
          },
        ],
        // kilocode_change start - CannonBolt AG-029
        subagents: [
          {
            sessionID: child.id,
            title: "child",
            steps: 1,
            cost: 0.75,
            tokens: { input: 200, output: 40, reasoning: 15, cache: { read: 400, write: 30 } },
            models: [direct],
          },
          {
            sessionID: sibling.id,
            title: "sibling",
            steps: 1,
            cost: 0.125,
            tokens: { input: 50, output: 10, reasoning: 0, cache: { read: 100, write: 5 } },
            models: [direct],
          },
        ],
        // kilocode_change end
      })
    }),
  )

  // kilocode_change start - CannonBolt AG-029
  it.instance("tells what each sub-agent used, with every model it ran on", () =>
    Effect.gen(function* () {
      const sessions = yield* Session.Service
      const root = yield* sessions.create({ title: "Plan" })
      const planner = ref("cannonbolt", "auto-max")
      const fast = ref("cannonbolt", "auto-fast")
      const tokens = { input: 10, output: 2, reasoning: 0, cache: { read: 4, write: 1 } }
      const run = Effect.fn(function* (sessionID: SessionID, model: typeof fast, cost: number) {
        const message = yield* seed(sessionID, model)
        yield* step({ sessionID, messageID: message.id, cost, tokens })
      })
      yield* run(root.id, planner, 1)
      expect((yield* ModelUsage.get(root.id))?.subagents).toBeUndefined()

      const explore = yield* sessions.create({ title: "Find it", agent: "explore", parentID: root.id })
      yield* run(explore.id, fast, 0)
      yield* run(explore.id, fast, 0)
      yield* run(explore.id, planner, 0.5)
      const nested = yield* sessions.create({ title: "Deeper", agent: "general", parentID: explore.id })
      yield* run(nested.id, fast, 0)
      // One that has not asked a model yet has nothing to tell.
      yield* sessions.create({ title: "Waiting", agent: "explore", parentID: root.id })

      const usage = yield* ModelUsage.get(root.id)
      expect(usage?.totals.steps).toBe(5)
      expect(usage?.models.map((model) => [model.modelID, model.steps])).toEqual([
        [planner.modelID, 2],
        [fast.modelID, 3],
      ])
      const found = [...(usage?.subagents ?? [])].sort((a, b) => a.title.localeCompare(b.title))
      expect(found).toEqual([
        { sessionID: nested.id, title: "Deeper", agent: "general", steps: 1, cost: 0, tokens, models: [fast] },
        {
          sessionID: explore.id,
          title: "Find it",
          agent: "explore",
          steps: 3,
          cost: 0.5,
          tokens: { input: 30, output: 6, reasoning: 0, cache: { read: 12, write: 3 } },
          models: [planner, fast],
        },
      ])
    }),
  )
  // kilocode_change end

  it.instance("returns undefined for a missing session", () =>
    Effect.gen(function* () {
      expect(yield* ModelUsage.get(SessionID.make("ses_missing"))).toBeUndefined()
    }),
  )

  it.instance("scopes persisted cost to a session and its descendants, including reverted history", () =>
    Effect.gen(function* () {
      const sessions = yield* Session.Service
      const root = yield* sessions.create({ title: "root" })
      const child = yield* sessions.create({ title: "child", parentID: root.id })
      const sibling = yield* sessions.create({ title: "sibling", parentID: root.id })
      const grand = yield* sessions.create({ title: "grandchild", parentID: child.id })
      const model = ref("test", "model")
      for (const [session, cost] of [
        [root, 1],
        [child, 2],
        [sibling, 4],
        [grand, 8],
      ] as const) {
        const message = yield* seed(session.id, model)
        yield* step({
          sessionID: session.id,
          messageID: message.id,
          cost,
          tokens: message.tokens,
        })
      }

      expect((yield* ModelUsage.get(root.id))?.sessionCost).toBe(15)
      expect((yield* ModelUsage.get(child.id))?.sessionCost).toBe(10)
      expect((yield* ModelUsage.get(grand.id))?.sessionCost).toBe(8)
      expect((yield* ModelUsage.get(sibling.id))?.sessionCost).toBe(4)

      // Undo hides transcript rows, but does not refund their recorded spend.
      const messages = yield* sessions.messages({ sessionID: child.id })
      yield* sessions.setRevert({
        sessionID: child.id,
        revert: { messageID: messages.at(0)!.info.id },
        summary: undefined,
      })
      expect((yield* ModelUsage.get(child.id))?.sessionCost).toBe(10)
      expect((yield* ModelUsage.get(child.id))?.totals.cost).toBe(15)
    }),
  )

  it.instance("keeps usage correct when step-finish parts are inserted, updated, and deleted", () =>
    Effect.gen(function* () {
      const sessions = yield* Session.Service
      const root = yield* sessions.create({ title: "usage updates" })
      const model = ref("test", "model")
      const message = yield* seed(root.id, model)
      const empty = yield* ModelUsage.get(root.id)
      const { db } = yield* Database.Service
      yield* db.run(sql`
        INSERT INTO part (id, message_id, session_id, time_created, time_updated, data)
        VALUES (${PartID.ascending()}, ${message.id}, ${root.id}, 1, 1, '{')`)
      const part = {
        id: PartID.ascending(),
        messageID: message.id,
        sessionID: root.id,
        type: "step-finish",
        reason: "stop",
        cost: 0.25,
        tokens: { input: 10, output: 2, reasoning: 1, cache: { read: 4, write: 3 } },
      } satisfies MessageV2.StepFinishPart
      yield* sessions.updatePart(part)
      yield* sessions.updatePart({
        id: PartID.ascending(),
        messageID: message.id,
        sessionID: root.id,
        type: "text",
        text: "Non-step output must not contribute to usage",
      })
      const usage = { steps: 1, cost: part.cost, tokens: part.tokens }
      expect(yield* ModelUsage.get(root.id)).toEqual({
        sessionIDs: [root.id],
        sessionCost: 0.25,
        totals: usage,
        models: [{ ...model, ...usage }],
      })

      const updated = { ...part, cost: 0.5, tokens: { ...part.tokens, input: 20 } }
      yield* sessions.updatePart(updated)
      const totals = { steps: 1, cost: updated.cost, tokens: updated.tokens }
      expect(yield* ModelUsage.get(root.id)).toEqual({
        sessionIDs: [root.id],
        sessionCost: 0.5,
        totals,
        models: [{ ...model, ...totals }],
      })

      // Changing the discriminator must remove and restore partial-index membership.
      yield* sessions.updatePart({
        id: part.id,
        messageID: message.id,
        sessionID: root.id,
        type: "text",
        text: "Replaced step",
      })
      expect(yield* ModelUsage.get(root.id)).toEqual(empty)
      yield* sessions.updatePart(updated)
      expect((yield* ModelUsage.get(root.id))?.totals).toEqual(totals)
      yield* sessions.removePart({ sessionID: root.id, messageID: message.id, partID: part.id })
      expect(yield* ModelUsage.get(root.id)).toEqual(empty)
    }),
  )
})

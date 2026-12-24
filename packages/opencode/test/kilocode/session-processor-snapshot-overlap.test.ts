// kilocode_change - new file (CannonBolt AG-034): the model request goes out while the first snapshot runs
//
// On Windows a step's first snapshot (several git commands) took about a second, and the processor took
// it before asking the model. It now runs while the request goes out; the step-start record (and every
// tool, see snapshot-gate.test.ts) waits for it, so undo still has the state from before the step.
import { LayerNode } from "@opencode-ai/core/effect/layer-node"
import { SessionProjector } from "@opencode-ai/core/session/projector"
import { NodeFileSystem } from "@effect/platform-node"
import { describe, expect } from "bun:test"
import { Effect, Fiber, Layer } from "effect"
import * as Stream from "effect/Stream"
import { LLMEvent, type LLMEvent as Event } from "@opencode-ai/llm"
import { Database } from "@opencode-ai/core/database/database"
import path from "path"
import { Agent as AgentSvc } from "../../src/agent/agent"
import { Bus } from "../../src/bus"
import { Config } from "../../src/config/config"
import { RuntimeFlags } from "../../src/effect/runtime-flags"
import { EventV2Bridge } from "../../src/event-v2-bridge"
import { Image } from "../../src/image/image"
import { Permission } from "../../src/permission"
import { Plugin } from "../../src/plugin"
import type { Provider } from "../../src/provider/provider"
import { ProviderV2 } from "@opencode-ai/core/provider"
import { ModelV2 } from "@opencode-ai/core/model"
import { Session } from "../../src/session/session"
import { LLM } from "../../src/session/llm"
import { MessageV2 } from "../../src/session/message-v2"
import { SessionProcessor } from "../../src/session/processor"
import { MessageID } from "../../src/session/schema"
import { SessionStatus } from "../../src/session/status"
import { SessionSummary } from "../../src/session/summary"
import { Snapshot } from "../../src/snapshot"
import { SyncEvent } from "../../src/sync"
import * as Log from "@opencode-ai/core/util/log"
import * as CrossSpawnSpawner from "@opencode-ai/core/cross-spawn-spawner"
import { provideTmpdirProject } from "../fixture/fixture"
import { testEffect } from "../lib/effect"

Log.init({ print: false })

const ref = { providerID: ProviderV2.ID.make("test"), modelID: ModelV2.ID.make("test-model") }

// What the stand-in snapshot and model saw, reset by each test.
const seen = {
  tracks: 0,
  finished: 0,
  interrupted: 0,
  asked: 0,
  askedWhileTracking: 0,
  release: () => {},
  replies: [] as Stream.Stream<Event, unknown>[],
}
function reset() {
  let release!: () => void
  const gate = new Promise<void>((resolve) => (release = resolve))
  Object.assign(seen, { tracks: 0, finished: 0, interrupted: 0, asked: 0, askedWhileTracking: 0, replies: [] })
  seen.release = release
  return gate
}
let gate = reset()

// The first snapshot waits until the test releases it; later ones are immediate.
const snapshotLayer = Layer.succeed(
  Snapshot.Service,
  Snapshot.Service.of({
    init: () => Effect.void,
    cleanup: () => Effect.void,
    track: () =>
      Effect.gen(function* () {
        const n = ++seen.tracks
        if (n === 1) yield* Effect.promise(() => gate)
        seen.finished++
        return `snap-${n}`
      }).pipe(Effect.onInterrupt(() => Effect.sync(() => void seen.interrupted++))),
    patch: (hash) => Effect.succeed({ hash, files: [] }),
    restore: () => Effect.void,
    revert: () => Effect.void,
    diff: () => Effect.succeed(""),
    diffFull: () => Effect.succeed([]),
    diffFile: () => Effect.succeed(undefined),
  }),
)

const llmLayer = Layer.succeed(
  LLM.Service,
  LLM.Service.of({
    stream: () => {
      seen.asked++
      if (seen.tracks > seen.finished) seen.askedWhileTracking++
      return seen.replies.shift() ?? Stream.empty
    },
  }),
)

const root = LayerNode.group([
  SessionProcessor.node,
  Session.node,
  SessionProjector.node,
  MessageV2.node,
  Snapshot.node,
  AgentSvc.node,
  Permission.node,
  Plugin.node,
  Config.node,
  SessionSummary.node,
  Image.node,
  SessionStatus.node,
  EventV2Bridge.node,
  Database.node,
  CrossSpawnSpawner.node,
  RuntimeFlags.node,
  LLM.node,
])
const env = LayerNode.compile(root, [
  [LLM.node, llmLayer],
  [Snapshot.node, snapshotLayer],
  [RuntimeFlags.node, RuntimeFlags.layer()],
]).pipe(Layer.provideMerge(Layer.mergeAll(NodeFileSystem.layer, Bus.layer, SyncEvent.defaultLayer)))

const it = testEffect(env)

function model(): Provider.Model {
  return {
    id: ref.modelID,
    providerID: ref.providerID,
    name: "Test",
    limit: { context: 128000, output: 4096 },
    cost: { input: 0, output: 0, cache: { read: 0, write: 0 } },
    capabilities: {
      toolcall: true,
      attachment: false,
      reasoning: false,
      temperature: true,
      input: { text: true, image: false, audio: false, video: false },
      output: { text: true, image: false, audio: false, video: false },
    },
    api: { npm: "@ai-sdk/openai" },
    options: {},
  } as Provider.Model
}

const usage = () => ({ inputTokens: 10, outputTokens: 2, totalTokens: 12 })

/** Creates the step and runs it in the background, as the prompt loop does (create, then process). */
const startStep = Effect.fn("SnapshotOverlapTest.startStep")(function* (dir: string) {
  const processors = yield* SessionProcessor.Service
  const session = yield* Session.Service
  const chat = yield* session.create({})
  const parent = yield* session.updateMessage({
    id: MessageID.ascending(),
    role: "user",
    sessionID: chat.id,
    agent: "code",
    model: ref,
    time: { created: Date.now() },
  })
  const msg: MessageV2.Assistant = {
    id: MessageID.ascending(),
    role: "assistant",
    sessionID: chat.id,
    parentID: parent.id,
    mode: "code",
    agent: "code",
    path: { cwd: path.resolve(dir), root: path.resolve(dir) },
    cost: 0,
    tokens: { input: 0, output: 0, reasoning: 0, cache: { read: 0, write: 0 } },
    modelID: ref.modelID,
    providerID: ref.providerID,
    time: { created: Date.now() },
  }
  yield* session.updateMessage(msg)
  const mdl = model()
  const step = yield* Effect.gen(function* () {
    const handle = yield* processors.create({ assistantMessage: msg, sessionID: chat.id, model: mdl })
    return yield* handle.process({
      user: parent as MessageV2.User,
      sessionID: chat.id,
      model: mdl,
      agent: { name: "code", mode: "primary", permission: [], options: {} } as any,
      system: [],
      messages: [],
      tools: {},
    })
  }).pipe(Effect.forkChild)
  return { msg, step }
})

/** Waits (real time) until `done` holds, at most about a second. */
const until = (done: () => boolean) =>
  Effect.gen(function* () {
    for (let i = 0; i < 50 && !done(); i++) yield* Effect.sleep("20 millis")
    return done()
  })

describe("session processor: the first snapshot runs while the request goes out (AG-034)", () => {
  it.live("asks the model before the first snapshot finishes, and records that snapshot at step-start", () =>
    provideTmpdirProject(
      (dir) =>
        Effect.gen(function* () {
          gate = reset()
          seen.replies.push(
            Stream.make(
              LLMEvent.stepStart({ index: 0 }),
              LLMEvent.textStart({ id: "t" }),
              LLMEvent.textDelta({ id: "t", text: "Hello" }),
              LLMEvent.textEnd({ id: "t" }),
              LLMEvent.stepFinish({ index: 0, reason: "stop", usage: usage() }),
              LLMEvent.finish({ reason: "stop", usage: usage() }),
            ),
          )
          const { msg, step } = yield* startStep(dir)
          const askedEarly = yield* until(() => seen.asked > 0)
          const askedWhileTracking = seen.askedWhileTracking
          const startsBeforeSnapshot = (yield* MessageV2.parts(msg.id)).filter((p) => p.type === "step-start").length
          seen.release()
          yield* Fiber.join(step)

          // the request went out while the first snapshot was still running
          expect(askedEarly).toBe(true)
          expect(askedWhileTracking).toBe(1)
          // nothing of the step was recorded before its snapshot was taken
          expect(startsBeforeSnapshot).toBe(0)
          const parts = yield* MessageV2.parts(msg.id)
          expect(parts.find((p) => p.type === "step-start")).toMatchObject({ snapshot: "snap-1" })
          expect(parts.find((p) => p.type === "text")).toMatchObject({ text: "Hello" })
          expect(seen.interrupted).toBe(0)
        }),
      { git: true },
    ),
  )

  it.live("Stop while the first snapshot runs ends the step at once and stops the snapshot", () =>
    provideTmpdirProject(
      (dir) =>
        Effect.gen(function* () {
          gate = reset()
          seen.replies.push(Stream.never)
          const { step } = yield* startStep(dir)
          expect(yield* until(() => seen.asked > 0)).toBe(true)
          const started = Date.now()
          yield* Fiber.interrupt(step)
          const took = Date.now() - started
          seen.release()

          // no tool ran (tools wait for the snapshot), so nothing is left to record: the unfinished
          // snapshot is stopped, not awaited (it could be waiting on the slow-repository question)
          expect(took).toBeLessThan(1000)
          expect(seen.interrupted).toBe(1)
          expect(seen.finished).toBe(0)
        }),
      { git: true },
    ),
  )
})

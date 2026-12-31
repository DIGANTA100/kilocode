// kilocode_change - new file (CannonBolt IQ-009): a gateway combo that falls back records the model that
// answered. The processor harness is the one in session-processor-empty-tool-calls.test.ts.
import { LayerNode } from "@opencode-ai/core/effect/layer-node"
import { SessionProjector } from "@opencode-ai/core/session/projector"
import { NodeFileSystem } from "@effect/platform-node"
import { describe, expect, test } from "bun:test"
import { Context, Effect, Layer } from "effect"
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
import { LLMAISDK } from "../../src/session/llm/ai-sdk"
import { CannonBoltFallback } from "../../src/kilocode/session/gateway-fallback"
import * as Log from "@opencode-ai/core/util/log"
import * as CrossSpawnSpawner from "@opencode-ai/core/cross-spawn-spawner"
import { provideTmpdirProject } from "../fixture/fixture"
import { testEffect } from "../lib/effect"

Log.init({ print: false })

const ref = {
  providerID: ProviderV2.ID.make("test"),
  modelID: ModelV2.ID.make("test-model"),
}

type Script = Stream.Stream<Event, unknown>

class TestLLM extends Context.Service<
  TestLLM,
  {
    readonly reply: (...items: Event[]) => Effect.Effect<void>
    readonly script: (item: Script) => Effect.Effect<void>
  }
>()("@test/GatewayFallbackLLM") {}

class State extends Context.Service<State, { readonly queue: Script[] }>()("@test/GatewayFallbackState") {}

function model(selection = ref): Provider.Model {
  return {
    id: selection.modelID,
    providerID: selection.providerID,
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

function usage() {
  return {
    inputTokens: 100,
    outputTokens: 41,
    totalTokens: 141,
  }
}

const stateNode = LayerNode.make({
  service: State,
  layer: Layer.sync(State, () => State.of({ queue: [] })),
  deps: [],
})
const llmNode = LayerNode.make({
  service: LLM.Service,
  layer: Layer.effect(
    LLM.Service,
    Effect.gen(function* () {
      const state = yield* State
      return LLM.Service.of({ stream: () => state.queue.shift() ?? Stream.empty })
    }),
  ),
  deps: [stateNode],
})
const testNode = LayerNode.make({
  service: TestLLM,
  layer: Layer.effect(
    TestLLM,
    Effect.gen(function* () {
      const state = yield* State
      const push = (item: Script) => Effect.sync(() => state.queue.push(item)).pipe(Effect.asVoid)
      return TestLLM.of({ reply: (...items) => push(Stream.make(...items)), script: push })
    }),
  ),
  deps: [stateNode],
})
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
  testNode,
])
const env = LayerNode.compile(root, [
  [LLM.node, llmNode],
  [RuntimeFlags.node, RuntimeFlags.layer()],
]).pipe(Layer.provideMerge(Layer.mergeAll(NodeFileSystem.layer, Bus.layer, SyncEvent.defaultLayer)))

const it = testEffect(env)

const setup = Effect.fn("GatewayFallbackTest.setup")(function* (dir: string) {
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
  const handle = yield* processors.create({ assistantMessage: msg, sessionID: chat.id, model: mdl })
  const input: LLM.StreamInput = {
    user: parent as MessageV2.User,
    sessionID: chat.id,
    model: mdl,
    agent: { name: "code", mode: "primary", permission: [], options: {} } as any,
    system: [],
    messages: [],
    tools: {},
  }
  return { msg, handle, input }
})

const fellBack = { cannonbolt: { route: "b/small", fallbackFrom: "a/big" } }
const served = ModelV2.ID.make("b/small")

describe("CannonBolt IQ-009: the gateway's fallback headers", () => {
  test("record the model that answered and the planned one, whatever the header case", () => {
    const metadata = CannonBoltFallback.write(
      { kilo: { vercelID: "x" } },
      { "X-CB-Fallback-From": "a/big", "X-CB-Route": "b/small" },
    )
    expect(metadata).toEqual({ kilo: { vercelID: "x" }, ...fellBack })
    expect(CannonBoltFallback.read(metadata, ref.providerID)).toEqual({ providerID: ref.providerID, modelID: served })
  })

  test("name no other model without a fallback: the planned model answered", () => {
    const planned = CannonBoltFallback.write(undefined, { "x-cb-route": "a/big" })
    expect(CannonBoltFallback.read(planned, ref.providerID)).toBeUndefined()
    expect(CannonBoltFallback.write(undefined, { "x-cb-fallback-from": "a/big" })).toBeUndefined()
    expect(CannonBoltFallback.read(undefined, ref.providerID)).toBeUndefined()
    expect(CannonBoltFallback.read({ cannonbolt: { route: "b/small" } }, ref.providerID)).toBeUndefined()
  })

  // CannonBolt IQ-020: "Auto" or a combo doesn't say which model answered, so the route is kept either way.
  test("keep the route of every answer, with or without a fallback", () => {
    expect(CannonBoltFallback.route(CannonBoltFallback.write(undefined, { "X-CB-Route": "a/big" }))).toBe("a/big")
    expect(CannonBoltFallback.route(fellBack)).toBe("b/small")
    expect(CannonBoltFallback.write(undefined, { "x-cb-route": "a big" })).toBeUndefined()
    expect(CannonBoltFallback.route({ cannonbolt: { route: "a/big\nsecret" } })).toBeUndefined()
    expect(CannonBoltFallback.route(undefined)).toBeUndefined()
  })

  test("refuse values a header cannot carry", () => {
    expect(
      CannonBoltFallback.write(undefined, { "x-cb-fallback-from": "a/big", "x-cb-route": "b small" }),
    ).toBeUndefined()
    expect(
      CannonBoltFallback.write(undefined, { "x-cb-fallback-from": "a/big", "x-cb-route": "b/" + "m".repeat(200) }),
    ).toBeUndefined()
    expect(
      CannonBoltFallback.read({ cannonbolt: { route: "b/small\nsecret", fallbackFrom: "a/big" } }, ref.providerID),
    ).toBeUndefined()
  })

  test("reach the step's provider metadata through the AI SDK adapter", async () => {
    const events = await Effect.runPromise(
      LLMAISDK.toLLMEvents(LLMAISDK.adapterState(), {
        type: "finish-step",
        response: {
          id: "response-1",
          timestamp: new Date(0),
          modelId: "small",
          headers: { "x-cb-fallback-from": "a/big", "x-cb-route": "b/small" },
        },
        finishReason: "stop",
        rawFinishReason: "stop",
        providerMetadata: undefined,
        usage: {
          inputTokens: 1,
          outputTokens: 1,
          totalTokens: 2,
          inputTokenDetails: { noCacheTokens: 1, cacheReadTokens: 0, cacheWriteTokens: 0 },
          outputTokenDetails: { textTokens: 1, reasoningTokens: 0 },
        },
      } as Parameters<typeof LLMAISDK.toLLMEvents>[1]),
    )
    const event = events[0]
    if (event?.type !== "step-finish") throw new Error("expected step-finish")
    expect(CannonBoltFallback.read(event.providerMetadata, ref.providerID)).toEqual({
      providerID: ref.providerID,
      modelID: served,
    })
  })

  it.effect(
    "the step-finish part names the model that answered a fallen-back step, and only that step",
    () =>
      provideTmpdirProject(
        (dir) =>
          Effect.gen(function* () {
            const test = yield* TestLLM
            yield* test.reply(
              LLMEvent.stepStart({ index: 0 }),
              LLMEvent.stepFinish({ index: 0, reason: "tool-calls", usage: usage(), providerMetadata: fellBack }),
              LLMEvent.stepStart({ index: 1 }),
              LLMEvent.stepFinish({
                index: 1,
                reason: "tool-calls",
                usage: usage(),
                providerMetadata: { cannonbolt: { route: "a/big" } },
              }),
              LLMEvent.stepStart({ index: 2 }),
              LLMEvent.stepFinish({ index: 2, reason: "stop", usage: usage() }),
              LLMEvent.finish({ reason: "stop", usage: usage() }),
            )
            const { msg, handle, input } = yield* setup(dir)
            yield* handle.process(input)
            const steps = (yield* MessageV2.parts(msg.id)).filter((part) => part.type === "step-finish")
            expect(steps.map((part) => part.model)).toEqual([
              { providerID: ref.providerID, modelID: served },
              undefined,
              undefined,
            ])
            // CannonBolt IQ-020: the route is kept on every step the gateway answered.
            expect(steps.map((part) => part.route)).toEqual(["b/small", "a/big", undefined])
          }),
        { git: true },
      ),
    120_000,
  )
})

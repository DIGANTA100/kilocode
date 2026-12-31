// kilocode_change - new file (CannonBolt IQ-020): the line under an answer that says what really answered.
import { afterEach, beforeEach, describe, expect, it } from "bun:test"
import * as vscode from "vscode"
import { buildAnswerDetailsSettingMessage } from "../../src/kilo-provider/answer-details-settings"
import { routeEarlyMessage } from "../../src/kilo-provider/early-message"
import { messageTurns } from "../../webview-ui/src/context/session-queue"
import { transcriptRows } from "../../webview-ui/src/context/transcript-rows"
import type { Message, Part, Provider } from "../../webview-ui/src/types/messages"
import {
  answerDetails,
  answerLabel,
  answerNames,
  formatElapsed,
  rememberProviderNames,
} from "../../webview-ui/src/utils/answer-details"
import { fixture } from "../fixtures/run"

const base = { sessionID: "s", createdAt: "2026-01-01T00:00:00.000Z", time: { created: 1 } }
const sent = { providerID: "cannonbolt", modelID: "cannonbolt/auto" }
const user = (id: string): Message => ({ ...base, id, role: "user" })
const assistant = (id: string, parentID: string, opts: Partial<Message> = {}): Message => ({
  ...base,
  ...sent,
  id,
  parentID,
  role: "assistant",
  ...opts,
})
const text = (id: string, messageID: string): Part => ({ id, messageID, type: "text", text: id })
const step = (id: string, messageID: string, opts: Record<string, unknown> = {}): Part =>
  ({
    id,
    messageID,
    type: "step-finish",
    tokens: { input: 100, output: 10, reasoning: 5, cache: { read: 1000, write: 20 } },
    time: { start: 0, end: 900, elapsed: 700 },
    ...opts,
  }) as Part
const lookup = (values: Record<string, Part[]>) => (id: string) => values[id] ?? []
const gateway = (modelID: string) => ({ providerID: "cannonbolt", modelID })

describe("what answered", () => {
  it("names the model Gateway-Lite answered with, not the Auto that was picked", () => {
    const parts = lookup({ a1: [text("t", "a1"), step("f", "a1", { route: "groq/small" })] })
    expect(answerDetails([assistant("a1", "u1")], parts)?.models).toEqual([gateway("groq/small")])
  })

  it("sums every step of the answer: cached tokens are sent, reasoning is received", () => {
    const parts = lookup({
      a1: [step("f1", "a1", { route: "groq/small" })],
      a2: [text("t", "a2"), step("f2", "a2", { route: "gemini/flash" }), step("f3", "a2", { route: "groq/small" })],
    })
    expect(answerDetails([assistant("a1", "u1"), assistant("a2", "u1")], parts)).toEqual({
      models: [gateway("groq/small"), gateway("gemini/flash")],
      input: 3360,
      cached: 3000,
      output: 45,
      elapsed: 2100,
    })
  })

  it("uses the step's own model, then the message's, when no route was recorded", () => {
    const own = { providerID: "openai", modelID: "gpt" }
    const message = assistant("a1", "u1", own)
    const routed = { providerID: "kilo", modelID: "routed" }
    expect(answerDetails([message], lookup({ a1: [step("f", "a1")] }))?.models).toEqual([own])
    expect(answerDetails([message], lookup({ a1: [step("f", "a1", { model: routed })] }))?.models).toEqual([routed])
  })

  it("is nothing when no step finished", () => {
    expect(answerDetails([assistant("a1", "u1")], lookup({ a1: [text("t", "a1")] }))).toBeUndefined()
    expect(answerDetails([], lookup({}))).toBeUndefined()
  })
})

describe("the names it shows", () => {
  const providers = {
    cannonbolt: {
      id: "cannonbolt",
      name: "CannonBolt Gateway-Lite",
      models: { "groq/small": { name: "Small" }, "cannonbolt/mine": { name: "Mine" } },
    },
    openai: { id: "openai", name: "OpenAI", models: { gpt: { name: "GPT" } } },
  } as unknown as Record<string, Provider>

  beforeEach(() => rememberProviderNames([{ id: "groq", friendlyName: "Groq" }, { id: "gemini" }]))
  afterEach(() => rememberProviderNames([]))

  it("is the provider behind Gateway-Lite, by its name or its id", () => {
    expect(answerNames(gateway("groq/small"), providers)).toEqual({ model: "Small", provider: "Groq" })
    expect(answerNames(gateway("gemini/models/flash"), providers)).toEqual({
      model: "models/flash",
      provider: "gemini",
    })
  })

  it("keeps Gateway-Lite as the provider of its own combos, and any other provider as it is", () => {
    expect(answerNames(gateway("cannonbolt/mine"), providers)).toEqual({
      model: "Mine",
      provider: "CannonBolt Gateway-Lite",
    })
    expect(answerNames({ providerID: "openai", modelID: "gpt" }, providers)).toEqual({
      model: "GPT",
      provider: "OpenAI",
    })
    expect(answerNames({ providerID: "gone", modelID: "x/y" }, undefined)).toEqual({ model: "x/y", provider: "gone" })
  })

  it("puts the models of one provider together", () => {
    const models = [gateway("groq/small"), gateway("gemini/flash"), gateway("groq/big")]
    expect(answerLabel(models, providers)).toEqual(["Small, big · Groq", "flash · gemini"])
  })

  it("shows short times with a tenth of a second, longer ones without", () => {
    expect([40, 840, 9_940, 9_960, 125_000].map((ms) => formatElapsed(ms, "en"))).toEqual([
      "0.1s",
      "0.8s",
      "9.9s",
      "10s",
      "2m 5s",
    ])
  })
})

describe("where it goes", () => {
  const u1 = user("u1")
  const a1 = assistant("a1", "u1")
  const a2 = assistant("a2", "u1")
  const parts = lookup({
    u1: [text("p", "u1")],
    a1: Array.from({ length: 10 }, (_, i) => text(`t${i}`, "a1")),
    a2: [text("t", "a2")],
  })
  const answers = (opts = {}) =>
    transcriptRows(messageTurns([u1, a1, a2]), parts, opts).flatMap((row) =>
      row.type === "assistant" ? [row.answer?.map((msg) => msg.id)] : [],
    )

  it("is once, under the last row of the answer, with every message behind it", () => {
    expect(answers()).toEqual([undefined, undefined, ["a1", "a2"]])
  })

  it("is nowhere while the answer is being written or waits in the queue", () => {
    expect(answers({ live: new Set(["u1"]) })).toEqual([undefined, undefined, undefined])
    expect(answers({ queued: new Set(["u1"]) })).toEqual([undefined, undefined, undefined])
  })

  it("is nowhere on a turn whose first steps are not loaded", () => {
    const turns = messageTurns([a2])
    expect(turns[0]?.partial).toBe(true)
    expect(transcriptRows(turns, parts).map((row) => (row.type === "assistant" ? row.answer : row))).toEqual([
      undefined,
    ])
  })

  it("keeps an unchanged row, and replaces it when the messages behind the answer change", () => {
    const before = transcriptRows(messageTurns([u1, a1, a2]), parts)
    expect(transcriptRows(messageTurns([u1, a1, a2]), parts, {}, before).at(-1)).toBe(before.at(-1)!)
    expect(transcriptRows(messageTurns([u1, a2]), parts, {}, before).at(-1)).toMatchObject({ answer: [{ id: "a2" }] })
  })
})

describe("the setting", () => {
  type Stub = { getConfiguration: (section?: string) => { get: <T>(key: string, fallback?: T) => T | undefined } }
  const stub = vscode.workspace as unknown as Stub
  const original = stub.getConfiguration
  const state = new Map<string, unknown>()

  beforeEach(() => {
    state.clear()
    stub.getConfiguration = (section) => ({
      get: <T>(key: string, fallback?: T) => {
        const id = `${section}.${key}`
        return state.has(id) ? (state.get(id) as T) : fallback
      },
    })
  })
  afterEach(() => {
    stub.getConfiguration = original
  })

  it("is on by default and follows what the user chose", async () => {
    expect(buildAnswerDetailsSettingMessage()).toEqual({ type: "answerDetailsSettingLoaded", visible: true })
    state.set("cannonbolt.agent.showAnswerDetails", false)
    const posted: unknown[] = []
    const ctx = { post: (msg: unknown) => posted.push(msg) } as unknown as Parameters<typeof routeEarlyMessage>[1]
    expect(await routeEarlyMessage({ type: "requestAnswerDetailsSetting" }, ctx)).toBe(true)
    expect(posted).toEqual([{ type: "answerDetailsSettingLoaded", visible: false }])
  })
})

it(
  "the line shows model, provider, tokens and time, and goes with the setting",
  () => fixture("answer-details"),
  30_000,
)

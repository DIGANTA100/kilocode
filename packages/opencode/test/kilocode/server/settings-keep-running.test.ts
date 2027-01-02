// kilocode_change - new file (CannonBolt): a saved setting must not stop the agents at work
import { afterEach, describe, expect, setDefaultTimeout, test } from "bun:test"
import path from "path"
import { Global } from "@opencode-ai/core/global"
import * as Log from "@opencode-ai/core/util/log"
import { registerDisposer } from "../../../src/effect/instance-registry"
import { harmless } from "../../../src/kilocode/project/harmless-settings"
import { KeepRunning } from "../../../src/kilocode/project/keep-running"
import { Server } from "../../../src/server/server"
import { resetDatabase } from "../../fixture/db"
import { disposeAllInstances, tmpdir } from "../../fixture/fixture"

void Log.init({ print: false })
setDefaultTimeout(90_000)

const root = Global.Path.config

type Request = { temperature?: number; finish: () => void }

/** A model that starts each answer and finishes it when told to. */
function model() {
  const requests: Request[] = []
  const server = Bun.serve({
    port: 0,
    hostname: "127.0.0.1",
    idleTimeout: 0,
    fetch: async (request) => {
      const body = (await request.json()) as { temperature?: number; tools?: unknown[] }
      const chunk = (delta: object, finish: string | null = null) =>
        `data: ${JSON.stringify({ id: "c", object: "chat.completion.chunk", created: 1, model: "slow", choices: [{ index: 0, delta, finish_reason: finish }] })}\n\n`
      const end = `${chunk({ content: "finished" })}${chunk({}, "stop")}data: [DONE]\n\n`
      const headers = { "content-type": "text/event-stream" }
      // A title request has no tools: it is no agent's work.
      if (!body.tools?.length) return new Response(chunk({ role: "assistant", content: "Title" }) + end, { headers })
      const text = new TextEncoder()
      return new Response(
        new ReadableStream({
          start(controller) {
            controller.enqueue(text.encode(chunk({ role: "assistant", content: "started " })))
            requests.push({
              temperature: body.temperature,
              finish: () => {
                controller.enqueue(text.encode(end))
                controller.close()
              },
            })
          },
        }),
        { headers },
      )
    },
  })
  return { requests, url: `http://127.0.0.1:${server.port}/v1`, stop: () => server.stop(true) }
}

async function until<T>(read: () => T | Promise<T>, what: string, state?: () => Promise<unknown>) {
  for (const end = Date.now() + 30_000; Date.now() < end; await Bun.sleep(20)) {
    const value = await read()
    if (value) return value
  }
  throw new Error(`timed out: ${what} ${state ? JSON.stringify(await state()) : ""}`)
}

/** Two projects on one server: an agent is at work in the first, nobody in the second. */
async function setup() {
  const llm = model()
  const global = await tmpdir()
  // A snapshot that takes long asks the user and waits for the answer, which no one gives here.
  const plain = { config: { formatter: false, lsp: false, snapshot: false } } as const
  const [first, second] = [await tmpdir({ ...plain, git: true }), await tmpdir({ ...plain, git: true })]
  ;(Global.Path as { config: string }).config = global.path
  await disposeAllInstances()
  const provider = {
    npm: "@ai-sdk/openai-compatible",
    name: "Slow",
    options: { baseURL: llm.url, apiKey: "none" },
    models: { slow: { name: "Slow", tool_call: true, temperature: true, limit: { context: 100000, output: 8000 } } },
  }
  await Bun.write(
    path.join(global.path, "kilo.json"),
    JSON.stringify({ model: "slow/slow", provider: { slow: provider }, mcp: { old: { enabled: false } } }),
  )
  const app = Server.Default().app
  const call = async (directory: string, input: string, method = "GET", body?: unknown) => {
    const response = await app.request(input, {
      method,
      headers: { "x-kilo-directory": directory, "content-type": "application/json" },
      ...(body ? { body: JSON.stringify(body) } : {}),
    })
    expect([input, response.status < 300]).toEqual([input, true])
    const text = await response.text()
    return text ? JSON.parse(text) : undefined
  }
  const disposed: string[] = []
  const off = registerDisposer(async (directory) => void disposed.push(directory))
  const [busy, idle] = [first.path, second.path]
  await call(idle, "/config")
  const session = (await call(busy, "/session", "POST", {})) as { id: string }
  const prompt = async () => {
    const before = llm.requests.length
    await call(busy, `/session/${session.id}/prompt_async`, "POST", { parts: [{ type: "text", text: "Hello" }] })
    return until(() => llm.requests[before], "the model's request")
  }
  return {
    busy,
    idle,
    disposed,
    call,
    prompt,
    save: async (scope: "global" | "project", set: object) => {
      const { targets } = await call(busy, `/config/overlay?scope=${scope}`)
      const { path: file, revision } = targets[scope]
      await call(busy, "/config/overlay", "PATCH", { scope, set, expected: { path: file, revision } })
    },
    answer: async () => {
      const messages = (await call(busy, `/session/${session.id}/message`)) as Array<{
        info: { role: string; error?: unknown }
        parts: Array<{ type: string; text?: string }>
      }>
      const last = messages.findLast((item) => item.info.role === "assistant")
      return { error: last?.info.error, text: last?.parts.flatMap((part) => part.text ?? []).join("") }
    },
    /** Reads the status without a request to the project, which would start it again. */
    done: () =>
      until(
        () => !KeepRunning.working(first.path),
        "the agent to finish",
        async () => ({
          requests: llm.requests.length,
          status: await call(busy, "/session/status"),
          questions: await call(busy, "/question"),
          messages: await call(busy, `/session/${session.id}/message`),
        }),
      ),
    [Symbol.asyncDispose]: async () => {
      off()
      llm.stop()
      await disposeAllInstances()
      for (const dir of [global, first, second]) await dir[Symbol.asyncDispose]()
    },
  }
}

afterEach(async () => {
  ;(Global.Path as { config: string }).config = root
  await disposeAllInstances()
  await resetDatabase()
})

describe("a setting saved while an agent is at work", () => {
  for (const scope of ["global", "project"] as const)
    test(`lets the agent finish and is used from the next message on (${scope})`, async () => {
      await using server = await setup()
      const first = await server.prompt()
      await server.save(scope, { agent: { code: { temperature: 0.3 } } })
      await server.save(scope, { model: "slow/other", terminal_command_display: "collapsed" })
      // Somebody else's project starts again at once, whenever the setting is everybody's.
      expect(server.disposed.filter((item) => item === server.busy)).toEqual([])
      expect(server.disposed.includes(server.idle)).toBe(scope === "global")

      first.finish()
      await server.done()
      expect(await server.answer()).toEqual({ error: undefined, text: "started finished" })
      const second = await server.prompt()
      expect([first.temperature, second.temperature]).toEqual([undefined, 0.3])
      expect(server.disposed.filter((item) => item === server.busy)).toEqual([server.busy])
      second.finish()
      await server.done()
      expect(await server.answer()).toEqual({ error: undefined, text: "started finished" })
      expect(server.disposed.filter((item) => item === server.busy)).toEqual([server.busy])
    })

  test("lets the agent finish when it is saved through the global config too", async () => {
    await using server = await setup()
    const first = await server.prompt()
    await server.call(server.busy, "/global/config", "PATCH", { default_agent: "ask" })
    expect(server.disposed).toEqual([server.idle])
    first.finish()
    await server.done()
    expect(await server.answer()).toEqual({ error: undefined, text: "started finished" })
  })

  test("stops the agent at once when the setting limits it", async () => {
    for (const scope of ["global", "project"] as const) {
      await using server = await setup()
      await server.prompt()
      await server.save(scope, { permission: { bash: "deny" } })
      await until(() => server.disposed.includes(server.busy), "the project to stop")
      expect((await server.answer()).text).not.toContain("finished")
    }
  })
})

describe("harmless", () => {
  const before = { mcp: { old: {} }, agent: {} }

  test("lets agents finish after an everyday setting", () => {
    for (const patch of [
      { model: "a/b" },
      { model: null, subagent_model: null },
      { agent: { code: { model: "a/b", temperature: 0.2 }, ask: { prompt: null } } },
      { mcp: { fresh: { type: "local", command: ["x"] } } },
    ])
      expect([patch, harmless(patch, before)]).toEqual([patch, true])
  })

  test("stops them after everything else, and what it doesn't know", () => {
    for (const patch of [
      { permission: { bash: "deny" } },
      { sandbox: { enabled: true } },
      { tools: { bash: false } },
      { privacy_mode: true },
      { share: "disabled" },
      { disabled_providers: ["a"] },
      { provider: { a: { options: { baseURL: "http://b" } } } },
      { agent: { code: { permission: { bash: "deny" } } } },
      { agent: { code: { model: "a/b", tools: { bash: false } } } },
      { agent: { mine: null } },
      { agent: null },
      { mcp: { old: { enabled: false } } },
      { mcp: { old: null, fresh: {} } },
      { something_new: 1 },
      { model: "a/b", permission: { bash: "deny" } },
    ])
      expect([patch, harmless(patch, before)]).toEqual([patch, false])
  })
})

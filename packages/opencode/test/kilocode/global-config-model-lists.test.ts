// kilocode_change - new file (CannonBolt): a save of the providers' model lists must not stop running agents
import { afterEach, describe, expect, test } from "bun:test"
import path from "path"
import { Global } from "@opencode-ai/core/global"
import * as Log from "@opencode-ai/core/util/log"
import { GlobalBus } from "../../src/bus/global"
import { registerDisposer } from "../../src/effect/instance-registry"
import { ModelLists } from "../../src/kilocode/config/model-lists"
import { Server } from "../../src/server/server"
import { resetDatabase } from "../fixture/db"
import { disposeAllInstances, tmpdir } from "../fixture/fixture"

void Log.init({ print: false })

const root = Global.Path.config
const ID = "cannonbolt/mine"

type Model = { name: string; limit?: { context: number; output: number }; attachment?: boolean }

const sees: Model = { name: "Mine", limit: { context: 200000, output: 8000 }, attachment: true }
const blind: Model = { name: "Mine", limit: { context: 32000, output: 4000 }, attachment: false }

const gateway = (models: Record<string, Model>, options: Record<string, unknown> = {}) => ({
  cannonbolt: {
    npm: "@ai-sdk/openai-compatible",
    name: "Gateway",
    options: { baseURL: "http://127.0.0.1:9/v1", apiKey: "none", ...options },
    models,
  },
})

/** A server whose global config has one Gateway-Lite combo, used by two projects, and what happens to them. */
async function setup(project: object = {}) {
  const global = await tmpdir()
  const first = await tmpdir({ config: { formatter: false, lsp: false, ...project } })
  const second = await tmpdir({ config: { formatter: false, lsp: false } })
  ;(Global.Path as { config: string }).config = global.path
  await disposeAllInstances()
  await Bun.write(path.join(global.path, "kilo.json"), JSON.stringify({ provider: gateway({ [ID]: sees }) }))
  const app = Server.Default().app
  const headers = (directory: string) => ({ "x-kilo-directory": directory })
  const disposed: string[] = []
  const events: string[] = []
  const listener = (event: { directory?: string; payload: { type?: string } }) => {
    const type = event.payload.type
    if (type === "global.config.updated" || type === "global.disposed") events.push(type)
  }
  const off = registerDisposer(async (directory) => void disposed.push(directory))
  GlobalBus.on("event", listener)
  return {
    directories: [first.path, second.path],
    disposed,
    events,
    save: async (provider: object) => {
      const response = await app.request("/global/config", {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ provider }),
      })
      expect(response.status).toBe(200)
    },
    /** What an agent in the project uses: the model as the provider service gives it. */
    model: async (directory: string, id = ID) => {
      const response = await app.request("/provider", { headers: headers(directory) })
      const { all } = (await response.json()) as {
        all: Array<{ id: string; options: any; models: Record<string, any> }>
      }
      const provider = all.find((item) => item.id === "cannonbolt")!
      const model = provider.models[id]
      return model && { context: model.limit.context, attachment: model.capabilities.attachment, ...provider.options }
    },
    config: async (directory: string) => {
      const response = await app.request("/config", { headers: headers(directory) })
      return (await response.json()) as { provider: Record<string, any> }
    },
    [Symbol.asyncDispose]: async () => {
      off()
      GlobalBus.off("event", listener)
      for (const dir of [global, first, second]) await dir[Symbol.asyncDispose]()
    },
  }
}

afterEach(async () => {
  ;(Global.Path as { config: string }).config = root
  await disposeAllInstances()
  await resetDatabase()
})

describe("a save of the providers' model lists", () => {
  test("reaches every project at once without stopping what runs there", async () => {
    await using server = await setup()
    for (const dir of server.directories)
      expect(await server.model(dir)).toMatchObject({ context: 200000, attachment: true })

    await server.save(gateway({ [ID]: blind, "cannonbolt/new": sees }, { strict: true }))
    expect(server.disposed).toEqual([])
    expect(server.events).toEqual(["global.config.updated"])
    for (const dir of server.directories) {
      expect(await server.model(dir)).toMatchObject({ context: 32000, attachment: false, strict: true })
      expect(await server.model(dir, "cannonbolt/new")).toMatchObject({ context: 200000 })
      expect((await server.config(dir)).provider.cannonbolt.models[ID].limit.context).toBe(32000)
    }
  })

  test("says nothing when nothing changed, or the agent would save and hear of it forever", async () => {
    await using server = await setup()
    await server.model(server.directories[0]!)
    await server.save(gateway({ [ID]: sees }))
    expect(server.events).toEqual([])
    expect(server.disposed).toEqual([])
  })

  test("ends on the saved answer after several saves at once", async () => {
    await using server = await setup()
    for (const dir of server.directories) await server.model(dir)
    for (const round of [1, 2, 3, 4, 5]) {
      const limit = (n: number) => ({ context: round * 1000 + n, output: 10 })
      await Promise.all([1, 2, 3].map((n) => server.save(gateway({ [ID]: { ...sees, limit: limit(n) } }))))
      const file = await Bun.file(path.join(Global.Path.config, "kilo.json")).json()
      const { context } = file.provider.cannonbolt.models[ID].limit
      for (const dir of server.directories) expect(await server.model(dir)).toMatchObject({ context })
    }
    expect(server.disposed).toEqual([])
  })

  test("keeps the project's own answer for a model", async () => {
    await using server = await setup({
      provider: { cannonbolt: { models: { [ID]: { limit: { context: 1000, output: 10 } } } } },
    })
    const [own, other] = server.directories
    expect(await server.model(own!)).toMatchObject({ context: 1000 })
    await server.model(other!)
    await server.save(gateway({ [ID]: blind }))
    expect(await server.model(own!)).toMatchObject({ context: 1000 })
    expect(await server.model(other!)).toMatchObject({ context: 32000 })
  })

  test("still starts the projects again when the provider itself changes", async () => {
    await using server = await setup()
    for (const dir of server.directories) await server.model(dir)
    await server.save(gateway({ [ID]: blind }, { baseURL: "http://127.0.0.1:10/v1" }))
    expect(server.disposed.sort()).toEqual([...server.directories].sort())
    expect(server.events).toContain("global.disposed")
    expect(await server.model(server.directories[0]!)).toMatchObject({
      context: 32000,
      baseURL: "http://127.0.0.1:10/v1",
    })
  })
})

describe("ModelLists", () => {
  const config = (provider: object, rest: object = {}) => ({ provider, ...rest })
  const before = config(gateway({ [ID]: sees }))

  test("takes only changes to models and the strict flag of providers both configs have", () => {
    expect(ModelLists.only(before, config(gateway({ [ID]: blind })))).toBe(true)
    expect(ModelLists.only(before, config(gateway({})))).toBe(true)
    expect(ModelLists.only(before, config(gateway({ [ID]: sees }, { strict: true })))).toBe(true)
    for (const other of [
      before,
      {},
      config({}),
      config({ ...gateway({ [ID]: blind }), groq: { models: {} } }),
      config(gateway({ [ID]: blind }, { baseURL: "http://127.0.0.1:10/v1" })),
      config(gateway({ [ID]: blind }, { apiKey: "other" })),
      config(gateway({ [ID]: blind }), { model: "cannonbolt/other" }),
    ])
      expect(ModelLists.only(before, other)).toBe(false)
  })

  test("leaves what a plugin added to the loaded config, and the configs it compares", () => {
    const loaded: any = structuredClone({ ...before, mcp: { added: {} } })
    loaded.provider.plugin = { models: { extra: { name: "Extra" } } }
    loaded.provider.cannonbolt.models.extra = { name: "Extra" }
    const after = config(gateway({ "cannonbolt/new": sees }, { strict: false }))
    const copies = structuredClone([before, after])
    ModelLists.apply(loaded, before, after)
    expect(loaded.mcp).toEqual({ added: {} })
    expect(loaded.provider.plugin.models).toEqual({ extra: { name: "Extra" } })
    expect(Object.keys(loaded.provider.cannonbolt.models).sort()).toEqual(["cannonbolt/new", "extra"])
    expect(loaded.provider.cannonbolt.options).toMatchObject({ strict: false, apiKey: "none" })
    expect([before, after]).toEqual(copies as never)
  })
})

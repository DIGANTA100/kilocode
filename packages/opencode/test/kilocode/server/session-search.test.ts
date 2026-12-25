// kilocode_change - new file (CannonBolt AG-028): History finds a session by what was said in it.
import { $ } from "bun"
import { afterEach, describe, expect } from "bun:test"
import path from "path"
import { Effect, Layer } from "effect"
import * as Log from "@opencode-ai/core/util/log"
import { Session } from "../../../src/session/session"
import { Server } from "../../../src/server/server"
import { searchable } from "../../../src/kilocode/server/httpapi/handlers/session-search"
import { disposeAllInstances, TestInstance, tmpdir } from "../../fixture/fixture"
import { testEffect } from "../../lib/effect"

void Log.init({ print: false })

const it = testEffect(Layer.mergeAll(Session.defaultLayer))

type Found = {
  results: Array<{ session: { id: string; title: string }; matches: Array<{ source: string; text: string }> }>
}

const send = async (route: string, directory: string, body: unknown) =>
  Server.Default().app.request(route, {
    method: "POST",
    headers: { "content-type": "application/json", "x-kilo-directory": directory },
    body: JSON.stringify(body),
  })

/** A session in `directory` whose user said `text`. No model is asked. */
const said = async (directory: string, title: string, text: string, parentID?: string) => {
  const created = await send("/session", directory, { title, ...(parentID ? { parentID } : {}) })
  expect(created.status).toBe(200)
  const { id } = (await created.json()) as { id: string }
  const message = await send(`/session/${id}/message`, directory, {
    noReply: true,
    model: { providerID: "test", modelID: "test" },
    parts: [{ type: "text", text }],
  })
  expect(message.status).toBe(200)
  return id
}

const search = async (directory: string, body: unknown) => {
  const response = await send("/session-search", directory, body)
  expect(response.status).toBe(200)
  return (await response.json()) as Found
}

afterEach(async () => {
  await disposeAllInstances()
})

describe("session search route", () => {
  it.instance(
    "finds what was said, in the folders asked for and nowhere else",
    () =>
      Effect.gen(function* () {
        const test = yield* TestInstance
        yield* Effect.promise(async () => {
          const root = test.directory
          const worktree = path.join(root, ".kilo", "worktrees", "search")
          await $`git worktree add --quiet -b search ${worktree} HEAD`.cwd(root).quiet()
          await using other = await tmpdir({ git: true })

          const here = await said(root, "Login page", "Please fix the flux capacitor in the header")
          const child = await said(root, "Sub-agent", "Look at the flux capacitor", here)
          const there = await said(worktree, "Worktree task", "The flux capacitor needs a test")
          const foreign = await said(other.path, "Other project", "Another flux capacitor")
          await said(root, "Unrelated", "Nothing to see")

          // The default is this folder: not the worktree inside it, not the sub-agent's own session.
          const local = await search(root, { query: "flux capacitor" })
          expect(local.results.map((item) => item.session.id)).toEqual([here])
          expect(local.results[0]!.session.title).toBe("Login page")
          expect(local.results[0]!.matches).toEqual([
            { source: "user", text: "Please fix the flux capacitor in the header" },
          ])

          // The project's worktrees are searched when asked for; another project's folder is not.
          const both = await search(root, { query: "FLUX", directories: [root, worktree, other.path] })
          expect(both.results.map((item) => item.session.id).sort()).toEqual([here, there].sort())
          expect(both.results.map((item) => item.session.id)).not.toContain(child)
          expect((await search(root, { query: "flux", directories: [other.path] })).results).toEqual([])
          expect((await search(other.path, { query: "flux" })).results.map((item) => item.session.id)).toEqual([
            foreign,
          ])

          expect((await search(root, { query: "flux", directories: [root, worktree], limit: 1 })).results).toHaveLength(
            1,
          )
          // Every word must be there: one that isn't leaves nothing, not the closest session.
          expect((await search(root, { query: "header flux" })).results.map((item) => item.session.id)).toEqual([here])
          expect((await search(root, { query: "flux capacitor zebra" })).results).toEqual([])
          expect((await send("/session-search", root, { query: "   " })).status).toBe(400)
          expect((await send("/session-search", root, { query: "flux", limit: 51 })).status).toBe(400)
        })
      }),
    { git: true, config: { formatter: false, lsp: false } },
    120_000,
  )

  it.instance(
    "works in a folder without git, and with a query longer than the search takes",
    () =>
      Effect.gen(function* () {
        const test = yield* TestInstance
        yield* Effect.promise(async () => {
          const text = "one two three four five six seven eight nine ten eleven twelve thirteen fourteen"
          const id = await said(test.directory, "Counting", text)
          expect((await search(test.directory, { query: text })).results.map((item) => item.session.id)).toEqual([id])
        })
      }),
    { config: { formatter: false, lsp: false } },
    120_000,
  )

  it.effect("keeps a query within what the search takes", () =>
    Effect.sync(() => {
      expect(searchable("  a  b a ")).toBe("a b")
      expect(searchable("   ")).toBe("")
      expect(searchable("x".repeat(400))).toHaveLength(256)
      expect(searchable(Array.from({ length: 20 }, (_, index) => `w${index}`).join(" ")).split(" ")).toHaveLength(12)
    }),
  )
})

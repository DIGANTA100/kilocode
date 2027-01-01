// kilocode_change - new file (CannonBolt AG-022): the agent's browser_act tool asks for the right site, then acts.
import { AppNodeBuilder } from "@opencode-ai/core/effect/app-node-builder"
import { describe, expect, test } from "bun:test"
import { createServer } from "node:http"
import type { AddressInfo } from "node:net"
import { Effect, Exit, Layer } from "effect"
import { run, type Profile } from "@kilocode/sandbox"
import { Agent } from "@/agent/agent"
import { Env } from "@/env"
import * as ToolNetwork from "@/kilocode/sandbox/network"
import { BrowserActTool, browserRule } from "@/kilocode/tool/browser-act"
import { KiloToolRegistry } from "@/kilocode/tool/registry"
import { Permission } from "@/permission"
import { MessageID, SessionID } from "@/session/schema"
import { Tool } from "@/tool/tool"
import { Truncate } from "@/tool/truncate"
import { testEffect } from "../../lib/effect"

const it = testEffect(
  Layer.mergeAll(
    ToolNetwork.httpLayer,
    AppNodeBuilder.build(Truncate.node),
    AppNodeBuilder.build(Agent.node),
    AppNodeBuilder.build(Env.node),
  ),
)
const ctx = {
  sessionID: SessionID.make("ses_browser_act"),
  messageID: MessageID.make("msg_browser_act"),
  callID: "call_browser_act",
  agent: "build",
  abort: AbortSignal.any([]),
  messages: [],
  metadata: () => Effect.void,
  ask: () => Effect.void,
}
const profile: Profile = {
  filesystem: { allowWrite: [{ path: process.cwd(), kind: "subtree" }], denyWrite: [], denyNames: [".git"] },
  network: { mode: "deny", allowedHosts: [] },
  environment: { deny: [], set: {} },
}

type Seen = { path: string; body: Record<string, unknown> }

/** A stand-in for the extension's browser, with `url` open. */
const browser = Effect.fn(function* (url: string | undefined, act: (state: object) => Response) {
  const seen: Seen[] = []
  const state = { browserId: "b", sessionId: ctx.sessionID, status: "ready", url, title: "Shop", errors: 0 }
  const server = yield* Effect.acquireRelease(
    Effect.sync(() =>
      Bun.serve({
        hostname: "127.0.0.1",
        port: 0,
        fetch: async (request) => {
          expect(request.headers.get("authorization")).toBe("Bearer browser-secret")
          const path = new URL(request.url).pathname
          seen.push({ path, body: (await request.json()) as Record<string, unknown> })
          if (path === "/browser/act") return act(state)
          if (url && seen.at(-1)?.body.ref === "e4") return Response.json({ ...state, element: 'textbox "Name"' })
          return url ? Response.json(state) : Response.json({ error: "Browser session not found" }, { status: 400 })
        },
      }),
    ),
    (server) => Effect.promise(() => server.stop(true)),
  )
  const env = yield* Env.Service
  yield* env.set("KILO_BROWSER_BROKER_URL", server.url.origin)
  yield* env.set("KILO_BROWSER_BROKER_TOKEN", "browser-secret")
  const tool = yield* (yield* BrowserActTool).init()
  const asked: Array<{ permission: string; patterns: readonly string[]; always: readonly string[] }> = []
  const steps: Array<Record<string, unknown>> = []
  const call = (args: Tool.InferParameters<typeof BrowserActTool>, allow = true) =>
    run(
      profile,
      ToolNetwork.tool(
        ToolNetwork.builtin({ id: "browser_act" }),
        tool.execute(args, {
          ...ctx,
          ask: (request) =>
            Effect.gen(function* () {
              steps.push(request.metadata)
              asked.push({ permission: request.permission, patterns: request.patterns, always: request.always })
              if (!allow) yield* Effect.die(new Error("rejected by the user"))
            }),
        }),
      ),
    )
  return { call, seen, asked, steps }
})

describe("browser_act", () => {
  it.instance("acts on the user's own app under the approval that opened it, and shows the result", () =>
    Effect.gen(function* () {
      const page = yield* browser("http://localhost:3000/cart?x=1", (state) =>
        Response.json({
          ...state,
          errors: 1,
          logs: ["[error] cart failed"],
          outline: '- button "Added" [ref=e3]',
          screenshot: "data:image/jpeg;base64,anBlZw==",
          mime: "image/jpeg",
        }),
      )
      const result = yield* page.call({ action: "click", ref: "e3" })
      const pattern = ["navigate:http://localhost:3000"]
      expect(page.asked).toEqual([{ permission: "browser_open", patterns: pattern, always: pattern }])
      expect(page.seen.map((item) => item.path)).toEqual(["/browser/state", "/browser/act"])
      expect(page.seen[1].body).toMatchObject({
        sessionID: ctx.sessionID,
        origin: "http://localhost:3000",
        action: { action: "click", ref: "e3" },
      })
      expect(result.output).toContain("[error] cart failed")
      expect(result.output).toContain('- button "Added" [ref=e3]')
      expect(result.attachments).toHaveLength(1)
      expect(result.metadata).toMatchObject({ action: "click", status: "ready", errors: 1 })
    }).pipe(Effect.scoped),
  )

  it.instance("asks separately before it changes anything on a website, and does nothing when refused", () =>
    Effect.gen(function* () {
      const page = yield* browser("https://example.com/form", (state) => Response.json(state))
      yield* page.call({ action: "look" })
      expect(page.asked.at(-1)?.patterns).toEqual(["navigate:https://example.com"])
      const before = page.seen.length
      const exit = yield* Effect.exit(page.call({ action: "type", ref: "e4", text: "hello" }, false))
      expect(Exit.isFailure(exit)).toBe(true)
      expect(page.asked.at(-1)?.patterns).toEqual(["act:https://example.com"])
      expect(page.steps.at(-1)).toMatchObject({ operation: "type", text: "hello", element: 'textbox "Name"' })
      expect(page.seen.slice(before).map((item) => item.path)).toEqual(["/browser/state"])
    }).pipe(Effect.scoped),
  )

  it.instance("explains what went wrong without asking when no page is open", () =>
    Effect.gen(function* () {
      const none = yield* browser(undefined, () => Response.json({}))
      const missing = yield* none.call({ action: "look" })
      expect(missing.output).toContain("Open one with browser_open first")
      expect(missing.output).toContain("Browser session not found")
      expect(none.asked).toEqual([])

      const page = yield* browser("http://localhost:3000/", () =>
        Response.json({ error: "There is no element e9 on the page now." }, { status: 400 }),
      )
      const failed = yield* page.call({ action: "click", ref: "e9" })
      expect(failed.output).toContain("There is no element e9 on the page now.")
      expect(failed.metadata.status).toBe("error")
    }).pipe(Effect.scoped),
  )

  it.instance("asks again for the page when the browser doesn't answer, but never repeats an action", () =>
    Effect.gen(function* () {
      const seen: string[] = []
      const drop = { state: 2, act: 1 }
      const state = {
        browserId: "b",
        sessionId: ctx.sessionID,
        status: "ready",
        url: "http://localhost:3000/",
        errors: 0,
      }
      const server = yield* Effect.acquireRelease(
        Effect.promise(async () => {
          const server = createServer((req, res) => {
            const name = req.url === "/browser/act" ? "act" : "state"
            seen.push(name)
            if (drop[name]-- > 0) return void req.socket.destroy()
            req.resume().on("end", () => res.end(JSON.stringify(state)))
          })
          await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve))
          return server
        }),
        (server) => Effect.sync(() => (server.closeAllConnections(), server.close())),
      )
      const env = yield* Env.Service
      yield* env.set("KILO_BROWSER_BROKER_URL", `http://127.0.0.1:${(server.address() as AddressInfo).port}`)
      yield* env.set("KILO_BROWSER_BROKER_TOKEN", "browser-secret")
      const tool = yield* (yield* BrowserActTool).init()
      const result = yield* run(
        profile,
        ToolNetwork.tool(ToolNetwork.builtin({ id: "browser_act" }), tool.execute({ action: "click", ref: "e3" }, ctx)),
      )
      expect(result.output).toContain("The browser could not do that: Transport error")
      expect(seen.filter((name) => name === "act")).toHaveLength(1)
      expect(seen.filter((name) => name === "state").length).toBeGreaterThanOrEqual(3)
    }).pipe(Effect.scoped),
  )

  it.instance("is offered only while the browser is switched on", () =>
    Effect.gen(function* () {
      const flag = { on: false }
      const server = yield* Effect.acquireRelease(
        Effect.sync(() =>
          Bun.serve({ hostname: "127.0.0.1", port: 0, fetch: () => Response.json({ enabled: flag.on }) }),
        ),
        (server) => Effect.promise(() => server.stop(true)),
      )
      const before = { url: process.env.KILO_BROWSER_BROKER_URL, token: process.env.KILO_BROWSER_BROKER_TOKEN }
      yield* Effect.addFinalizer(() =>
        Effect.sync(() => {
          if (before.url === undefined) delete process.env.KILO_BROWSER_BROKER_URL
          else process.env.KILO_BROWSER_BROKER_URL = before.url
          if (before.token === undefined) delete process.env.KILO_BROWSER_BROKER_TOKEN
          else process.env.KILO_BROWSER_BROKER_TOKEN = before.token
        }),
      )
      process.env.KILO_BROWSER_BROKER_URL = server.url.origin
      process.env.KILO_BROWSER_BROKER_TOKEN = "browser-secret"
      const tools = ["browser_open", "browser_act", "read"].map((id) => ({ id }) as unknown as Tool.Def)
      const ids = Effect.map(KiloToolRegistry.applyVisibility(tools), (list) => list.map((tool) => tool.id))
      expect(yield* ids).toEqual(["read"])
      flag.on = true
      expect(yield* ids).toEqual(["browser_open", "browser_act", "read"])
    }).pipe(Effect.scoped),
  )

  test("treats only the user's own app as already approved", () => {
    const rule = (action: string, url: string) => browserRule(action, new URL(url))
    expect(rule("click", "http://localhost:3000")).toBe("navigate")
    expect(rule("type", "http://127.0.0.1:8080")).toBe("navigate")
    expect(rule("look", "https://example.com")).toBe("navigate")
    expect(rule("scroll", "https://example.com")).toBe("navigate")
    for (const action of ["click", "type", "press"]) expect(rule(action, "https://example.com")).toBe("act")
    expect(rule("click", "https://localhost.example.com")).toBe("act")
  })

  test("is hidden from an agent that may not use the browser", () => {
    const rules = Permission.fromConfig({ "*": "allow", browser_open: "deny" })
    expect([...Permission.disabled(["browser_open", "browser_act", "read"], rules)]).toEqual([
      "browser_open",
      "browser_act",
    ])
  })
})

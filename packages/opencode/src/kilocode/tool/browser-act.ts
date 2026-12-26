// kilocode_change - new file (CannonBolt AG-022): the agent clicks and types in the page that browser_open opened.
import { HttpClient } from "effect/unstable/http"
import { Effect, Schema } from "effect"
import { Env } from "@/env"
import { InstanceState } from "@/effect/instance-state"
import * as Network from "@/kilocode/sandbox/network"
import { Tool } from "@/tool/tool"
import { State } from "./browser-open"
import DESCRIPTION from "./browser-act.txt"

const Parameters = Schema.Struct({
  action: Schema.Literals(["look", "click", "type", "press", "scroll"]).annotate({
    description: "What to do. `look` only shows the page.",
  }),
  ref: Schema.optional(Schema.String).annotate({
    description: "The element's reference from the last outline, for example e12. Needed by click and type.",
  }),
  text: Schema.optional(Schema.String).annotate({ description: "The text to type. It replaces what is in the field." }),
  key: Schema.optional(Schema.String).annotate({ description: "The key to press, for example Enter, Tab or Escape." }),
  direction: Schema.optional(Schema.Literals(["up", "down"])).annotate({ description: "Where to scroll." }),
})

const Result = Schema.Struct({ ...State.fields, outline: Schema.optional(Schema.String) })

type Meta = { action: string; status: string; url?: string; title?: string; errors: number }

/** A website asks for its own approval before the agent changes anything on it; the user's own app asks only once. */
export function browserRule(action: string, url: URL) {
  const local = url.protocol === "http:" && ["localhost", "127.0.0.1"].includes(url.hostname)
  return local || action === "look" || action === "scroll" ? "navigate" : "act"
}

export const BrowserActTool = Tool.define<typeof Parameters, Meta, HttpClient.HttpClient | Env.Service, "browser_act">(
  "browser_act",
  Effect.gen(function* () {
    const http = yield* HttpClient.HttpClient
    const env = yield* Env.Service

    return {
      description: DESCRIPTION,
      parameters: Parameters,
      execute: (params: Schema.Schema.Type<typeof Parameters>, ctx: Tool.Context) =>
        Effect.gen(function* () {
          const failed = (output: string) => ({
            title: "Browser action failed",
            output,
            metadata: { action: params.action, status: "error", errors: 0 } satisfies Meta,
          })
          const instance = yield* InstanceState.context
          const base = yield* env.get("KILO_BROWSER_BROKER_URL")
          const token = yield* env.get("KILO_BROWSER_BROKER_TOKEN")
          if (!base || !token || !URL.canParse(base))
            return failed("The Integrated Browser is not available in this session.")

          const call = (path: "/browser/state" | "/browser/act", extra: Record<string, unknown> = {}) =>
            Effect.gen(function* () {
              const input = { sessionID: ctx.sessionID, directory: instance.directory, ...extra }
              const response = yield* Network.broker(http, new URL(base), token, input, ctx.abort, path)
              const body = yield* response.json.pipe(Effect.orElseSucceed(() => undefined))
              if (response.status >= 200 && response.status < 300) {
                return { state: yield* Schema.decodeUnknownEffect(Result)(body), error: undefined }
              }
              const message = body && typeof body === "object" && "error" in body ? body.error : undefined
              return { state: undefined, error: typeof message === "string" ? message : `HTTP ${response.status}` }
            }).pipe(
              Effect.catch((error) => Effect.succeed({ state: undefined, error: String(error.message).slice(0, 500) })),
            )

          const open = yield* call("/browser/state")
          const url = open.state?.url ? URL.parse(open.state.url) : undefined
          if (!url) {
            const reason = open.error ? ` (${open.error})` : ""
            return failed(`No page is open in this session's browser${reason}. Open one with browser_open first.`)
          }

          const rule = browserRule(params.action, url)
          const { action, ref, text, key, direction } = params
          yield* ctx.ask({
            permission: "browser_open",
            patterns: [`${rule}:${url.origin}`],
            always: [`${rule}:${url.origin}`],
            metadata: {
              operation: action,
              text,
              key,
              direction,
              url: url.href,
              rules: [`${rule}:${url.origin}`, `${rule}:*`],
            },
          })

          const done = yield* call("/browser/act", {
            origin: url.origin,
            action: { action, ref, text, key, direction },
          })
          const state = done.state
          if (!state) return failed(`The browser could not do that: ${done.error}`)
          return {
            title: `${action === "look" ? "Looked at" : action} ${state.title || state.url || "the page"}`,
            output: [
              `URL: ${state.url}.`,
              state.title ? `Title: ${state.title}.` : undefined,
              state.error ? `Note: ${state.error}` : undefined,
              `Console errors: ${state.errors}.`,
              state.logs?.length ? `Console:\n${state.logs.map((line) => `- ${line}`).join("\n")}` : undefined,
              state.outline ? `Page outline:\n${state.outline}` : undefined,
            ]
              .filter(Boolean)
              .join("\n"),
            metadata: { action, status: state.status, url: state.url, title: state.title, errors: state.errors },
            attachments: state.screenshot
              ? [{ type: "file" as const, mime: state.mime ?? "image/jpeg", url: state.screenshot }]
              : undefined,
          }
        }).pipe(Effect.orDie),
    }
  }),
)

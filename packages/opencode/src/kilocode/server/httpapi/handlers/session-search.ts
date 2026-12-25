// kilocode_change - new file (CannonBolt AG-028): handles the session search route.
import { Effect } from "effect"
import { HttpApiBuilder, HttpApiError } from "effect/unstable/httpapi"
import { Database } from "@opencode-ai/core/database/database"
import { InstanceState } from "@/effect/instance-state"
import { WorktreeFamily } from "@/kilocode/worktree-family"
import { Git } from "@/git"
import { RecallSearch } from "@/kilocode/session/recall-search"
import { InstanceHttpApi } from "@/server/routes/instance/httpapi/api"
import { SessionID } from "@/session/schema"
import { Session } from "@/session/session"
import { Filesystem } from "@/util/filesystem"
import { SessionSearchPayload } from "../groups/session-search"

/** The search refuses more than 12 words or 256 characters. In a search box the rest is simply not used. */
export function searchable(query: string) {
  return [...new Set(query.trim().slice(0, 256).split(/\s+/))].slice(0, 12).join(" ").trim()
}

export const sessionSearchHandlers = HttpApiBuilder.group(InstanceHttpApi, "session-search", (handlers) =>
  Effect.gen(function* () {
    const sessions = yield* Session.Service
    const database = yield* Database.Service
    const git = yield* Git.Service

    const search = Effect.fn("SessionSearchHttpApi.search")(function* (ctx: {
      payload: typeof SessionSearchPayload.Type
    }) {
      const query = searchable(ctx.payload.query)
      if (!query) return yield* new HttpApiError.BadRequest({})
      const state = yield* InstanceState.context
      const family = yield* WorktreeFamily.list().pipe(Effect.provideService(Git.Service, git))
      // Only this project's own folders: another project's sessions are never searched from here.
      const own = [state.directory, ...family].map((dir) => Filesystem.resolve(dir))
      const directories = (ctx.payload.directories ?? [state.directory])
        .map((dir) => Filesystem.resolve(dir))
        .filter((dir) => own.some((root) => Filesystem.contains(root, dir)))
      const found = yield* RecallSearch.search({
        query,
        projectID: state.project.id,
        directories,
        limit: ctx.payload.limit ?? 50,
        listed: true,
      }).pipe(Effect.provideService(Database.Service, database), Effect.orDie)
      // With no session that has every word, the search offers the closest ones. That helps the agent; in a
      // search box each word more must narrow the list.
      const complete = found.partial ? [] : found.results
      const results = yield* Effect.forEach(complete, (item) =>
        sessions.get(SessionID.make(item.id)).pipe(
          Effect.map((session) => [
            { session, matches: item.matches.map((match) => ({ source: match.source, text: match.text })) },
          ]),
          // Deleted while the search ran.
          Effect.catch(() => Effect.succeed([])),
        ),
      )
      return { results: results.flat() }
    })

    return handlers.handle("search", search)
  }),
)

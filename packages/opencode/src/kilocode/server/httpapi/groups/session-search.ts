// kilocode_change - new file (CannonBolt AG-028): searches what was said in past sessions, for History.
import { Schema } from "effect"
import { HttpApi, HttpApiEndpoint, HttpApiError, HttpApiGroup, OpenApi } from "effect/unstable/httpapi"
import { Session } from "@/session/session"
import { Authorization } from "@/server/routes/instance/httpapi/middleware/authorization"
import { InstanceContextMiddleware } from "@/server/routes/instance/httpapi/middleware/instance-context"
import {
  WorkspaceRoutingMiddleware,
  WorkspaceRoutingQuery,
} from "@/server/routes/instance/httpapi/middleware/workspace-routing"
import { described } from "@/server/routes/instance/httpapi/groups/metadata"

export const SessionSearchPayload = Schema.Struct({
  query: Schema.String.annotate({ description: "Words to find in the titles and messages of past sessions" }),
  directories: Schema.optional(Schema.Array(Schema.String)).annotate({
    description: "Folders whose sessions are searched: this project's folder and its worktrees. Default: this folder",
  }),
  limit: Schema.optional(Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: 50 }))).annotate({
    description: "The most sessions to return (default: 50)",
  }),
})

const SessionSearchResponse = Schema.Struct({
  results: Schema.Array(
    Schema.Struct({
      session: Session.Info,
      matches: Schema.Array(
        Schema.Struct({
          source: Schema.Literals(["user", "assistant", "reference", "error"]),
          text: Schema.String,
        }),
      ),
    }),
  ),
})

export const SessionSearchApi = HttpApi.make("session-search")
  .add(
    HttpApiGroup.make("session-search")
      .add(
        HttpApiEndpoint.post("search", "/session-search", {
          query: WorkspaceRoutingQuery,
          payload: SessionSearchPayload,
          success: described(
            SessionSearchResponse,
            "Sessions with the words, best match first, and where they were said",
          ),
          error: HttpApiError.BadRequest,
        }).annotateMerge(
          OpenApi.annotations({
            identifier: "sessionSearch.search",
            summary: "Search past sessions",
            description: "Find past sessions by their title or by what was said in them.",
          }),
        ),
      )
      .annotateMerge(
        OpenApi.annotations({
          title: "session-search",
          description: "CannonBolt session search routes.",
        }),
      )
      .middleware(InstanceContextMiddleware)
      .middleware(WorkspaceRoutingMiddleware)
      .middleware(Authorization),
  )
  .annotateMerge(
    OpenApi.annotations({
      title: "kilo HttpApi",
      version: "0.0.1",
      description: "Kilo HttpApi surface.",
    }),
  )

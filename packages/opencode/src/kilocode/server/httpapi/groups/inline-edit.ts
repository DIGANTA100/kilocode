// kilocode_change - new file (CannonBolt AG-016): the inline edit and quick ask route.
import { Schema } from "effect"
import { HttpApi, HttpApiEndpoint, HttpApiError, HttpApiGroup, OpenApi } from "effect/unstable/httpapi"
import { Authorization } from "@/server/routes/instance/httpapi/middleware/authorization"
import { InstanceContextMiddleware } from "@/server/routes/instance/httpapi/middleware/instance-context"
import {
  WorkspaceRoutingMiddleware,
  WorkspaceRoutingQuery,
} from "@/server/routes/instance/httpapi/middleware/workspace-routing"
import { described } from "@/server/routes/instance/httpapi/groups/metadata"

const root = "/inline-edit"

export const InlineEditPayload = Schema.Struct({
  mode: Schema.Literals(["edit", "ask"]).annotate({
    description: "edit: return the code that replaces the selection; ask: answer a question about it",
  }),
  instruction: Schema.String.check(Schema.isMinLength(1)).annotate({ description: "The user's request or question" }),
  selection: Schema.String.annotate({ description: "The selected code; empty for an edit at the cursor" }),
  before: Schema.optional(Schema.String).annotate({ description: "Code just before the selection, as context" }),
  after: Schema.optional(Schema.String).annotate({ description: "Code just after the selection, as context" }),
  language: Schema.optional(Schema.String).annotate({ description: "Editor language id" }),
  path: Schema.optional(Schema.String).annotate({ description: "File path relative to the workspace" }),
})

const InlineEditResponse = Schema.Struct({
  text: Schema.String,
})

export class InlineEditFailedError extends Schema.ErrorClass<InlineEditFailedError>("InlineEditFailedError")(
  { message: Schema.String },
  { httpApiStatus: 422 },
) {}

export const InlineEditApi = HttpApi.make("inline-edit")
  .add(
    HttpApiGroup.make("inline-edit")
      .add(
        HttpApiEndpoint.post("generate", root, {
          query: WorkspaceRoutingQuery,
          payload: InlineEditPayload,
          success: described(InlineEditResponse, "Replacement code (edit) or Markdown answer (ask)"),
          error: [HttpApiError.BadRequest, InlineEditFailedError],
        }).annotateMerge(
          OpenApi.annotations({
            identifier: "inlineEdit.generate",
            summary: "Inline edit or quick ask",
            description: "Rewrite the selected code as the user asks, or answer a question about it.",
          }),
        ),
      )
      .annotateMerge(
        OpenApi.annotations({
          title: "inline-edit",
          description: "CannonBolt inline edit routes.",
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

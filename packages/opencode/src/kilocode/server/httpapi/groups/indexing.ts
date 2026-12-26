import { Schema } from "effect"
import { HttpApi, HttpApiEndpoint, HttpApiGroup, OpenApi } from "effect/unstable/httpapi"
import { IndexingStatusInfo, IndexingWarningInfo } from "@/kilocode/indexing-event"
import { Authorization } from "@/server/routes/instance/httpapi/middleware/authorization"
import { InstanceContextMiddleware } from "@/server/routes/instance/httpapi/middleware/instance-context"
import {
  WorkspaceRoutingMiddleware,
  WorkspaceRoutingQuery,
} from "@/server/routes/instance/httpapi/middleware/workspace-routing"
import { described } from "@/server/routes/instance/httpapi/groups/metadata"

export { IndexingStatusInfo, IndexingStatusState, IndexingWarningInfo } from "@/kilocode/indexing-event"

export const KiloEmbeddingModel = Schema.Struct({
  id: Schema.String,
  name: Schema.String,
  dimension: Schema.Int.check(Schema.isGreaterThan(0)),
  scoreThreshold: Schema.Finite.check(Schema.isBetween({ minimum: 0, maximum: 1 })),
  note: Schema.optional(Schema.String),
})

export const KiloEmbeddingModelCatalog = Schema.Struct({
  defaultModel: Schema.String,
  models: Schema.Array(KiloEmbeddingModel),
  aliases: Schema.Record(Schema.String, Schema.String),
}).annotate({ identifier: "KiloEmbeddingModelCatalog" })

const root = "/indexing"
const IndexingConsent = Schema.Struct({
  enabled: Schema.Boolean,
  agree: Schema.optional(Schema.Array(Schema.String)).annotate({
    description: "Addresses the user agreed to send code to",
  }),
  retry: Schema.optional(Schema.Boolean).annotate({ description: "Start indexing again after it failed" }),
})

const IndexingDestination = Schema.Struct({
  name: Schema.String,
  reach: Schema.Literals(["here", "server", "away"]),
  place: Schema.String,
  model: Schema.optional(Schema.String),
})

/** Where indexing sends a project's code, for the consent screen (CannonBolt AG-014). */
export const IndexingDestinationsInfo = Schema.Struct({
  embeddings: IndexingDestination,
  store: IndexingDestination,
  agree: Schema.Array(Schema.String),
}).annotate({ identifier: "IndexingDestinations" })

export const IndexingPaths = {
  status: `${root}/status`,
  consent: `${root}/consent`,
  destinations: `${root}/destinations`,
  models: `${root}/models`,
  warnings: `${root}/warnings`,
} as const

export const IndexingApi = HttpApi.make("indexing")
  .add(
    HttpApiGroup.make("indexing")
      .add(
        HttpApiEndpoint.get("status", IndexingPaths.status, {
          query: WorkspaceRoutingQuery,
          success: described(IndexingStatusInfo, "Indexing status"),
        }).annotateMerge(
          OpenApi.annotations({
            identifier: "indexing.status",
            summary: "Get indexing status",
            description: "Retrieve the current code indexing status for the active project.",
          }),
        ),
        HttpApiEndpoint.get("warnings", IndexingPaths.warnings, {
          query: WorkspaceRoutingQuery,
          success: described(Schema.Array(IndexingWarningInfo), "Indexing warnings"),
        }).annotateMerge(
          OpenApi.annotations({
            identifier: "indexing.warnings",
            summary: "Get indexing warnings",
            description: "Retrieve code indexing warnings for the active project.",
          }),
        ),
      )
      .add(
        HttpApiEndpoint.get("models", IndexingPaths.models, {
          query: WorkspaceRoutingQuery,
          success: described(KiloEmbeddingModelCatalog, "Kilo embedding model catalog"),
        }).annotateMerge(
          OpenApi.annotations({
            identifier: "indexing.models",
            summary: "List Kilo embedding models",
            description: "Retrieve the embedding models available through the active Kilo account.",
          }),
        ),
      )
      .add(
        HttpApiEndpoint.put("consent", IndexingPaths.consent, {
          query: WorkspaceRoutingQuery,
          payload: IndexingConsent,
          success: described(IndexingStatusInfo, "Indexing status"),
        }).annotateMerge(
          OpenApi.annotations({
            identifier: "indexing.consent",
            summary: "Set indexing consent",
            description: "Set machine-local code indexing consent for the active project.",
          }),
        ),
      )
      .add(
        HttpApiEndpoint.get("destinations", IndexingPaths.destinations, {
          query: WorkspaceRoutingQuery,
          success: described(IndexingDestinationsInfo, "Indexing destinations"),
        }).annotateMerge(
          OpenApi.annotations({
            identifier: "indexing.destinations",
            summary: "Get indexing destinations",
            description: "Retrieve where code indexing sends the active project's code with the saved settings.",
          }),
        ),
      )
      .annotateMerge(
        OpenApi.annotations({
          title: "indexing",
          description: "Kilo indexing routes.",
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

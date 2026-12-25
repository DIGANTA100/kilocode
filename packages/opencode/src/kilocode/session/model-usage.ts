import { NonNegativeInt } from "@opencode-ai/core/schema"
import { Effect, Schema } from "effect"
import { ProviderV2 } from "@opencode-ai/core/provider"
import { ModelV2 } from "@opencode-ai/core/model"
import { ProjectV2 } from "@opencode-ai/core/project"
import { Database } from "@opencode-ai/core/database/database"
import { SessionID } from "@/session/schema"
import { sql } from "drizzle-orm"

export namespace ModelUsage {
  const Tokens = Schema.Struct({
    input: NonNegativeInt,
    output: NonNegativeInt,
    reasoning: NonNegativeInt,
    cache: Schema.Struct({
      read: NonNegativeInt,
      write: NonNegativeInt,
    }),
  })

  const Usage = Schema.Struct({
    steps: NonNegativeInt,
    cost: Schema.Finite,
    tokens: Tokens,
  })

  const Model = Schema.Struct({
    providerID: ProviderV2.ID,
    modelID: ModelV2.ID,
    ...Usage.fields,
  })

  type Model = typeof Model.Type

  // kilocode_change start - CannonBolt AG-029: what each sub-agent used, and with which models
  const Subagent = Schema.Struct({
    sessionID: SessionID,
    title: Schema.String,
    agent: Schema.optional(Schema.String),
    ...Usage.fields,
    models: Schema.Array(Schema.Struct({ providerID: ProviderV2.ID, modelID: ModelV2.ID })),
  })

  type Subagent = typeof Subagent.Type
  // kilocode_change end

  export const Info = Schema.Struct({
    sessionIDs: Schema.Array(SessionID),
    sessionCost: Schema.optional(Schema.Finite),
    totals: Usage,
    models: Schema.Array(Model),
    // kilocode_change - CannonBolt AG-029: oldest first; only sub-agents that used a model
    subagents: Schema.optional(Schema.Array(Subagent)),
  })

  type Info = typeof Info.Type

  type Anchor = {
    projectID: ProjectV2.ID
  }

  type Ancestor = {
    id: SessionID
    parentID: SessionID | null
  }

  type Row = {
    sessionID: SessionID // kilocode_change - CannonBolt AG-029
    providerID: ProviderV2.ID
    modelID: ModelV2.ID
    steps: number
    cost: number
    input: number
    output: number
    reasoning: number
    read: number
    write: number
  }

  // Scope aggregation to the already-resolved family session IDs via an IN list.
  // Re-deriving the family with an inline recursive CTE prevents SQLite from
  // using part_session_idx and forces a full scan of the entire part table
  // (seconds on large histories), which blocks the single-threaded server on
  // every session open. A concrete IN list lets the planner seek the index.
  // kilocode_change - CannonBolt AG-029: one row per session and model, so one scan gives the totals and the split
  const usageSql = (sessionIDs: SessionID[]) => sql`
    WITH step AS (
      SELECT
        part.session_id AS sessionID,
        coalesce(json_extract(part.data, '$.model.providerID'), json_extract(message.data, '$.providerID')) AS providerID,
        coalesce(json_extract(part.data, '$.model.modelID'), json_extract(message.data, '$.modelID')) AS modelID,
        max(0.0, cast(coalesce(json_extract(part.data, '$.cost'), 0) AS REAL)) AS cost,
        max(0, cast(coalesce(json_extract(part.data, '$.tokens.input'), 0) AS INTEGER)) AS input,
        max(0, cast(coalesce(json_extract(part.data, '$.tokens.output'), 0) AS INTEGER)) AS output,
        max(0, cast(coalesce(json_extract(part.data, '$.tokens.reasoning'), 0) AS INTEGER)) AS reasoning,
        max(0, cast(coalesce(json_extract(part.data, '$.tokens.cache.read'), 0) AS INTEGER)) AS cache_read,
        max(0, cast(coalesce(json_extract(part.data, '$.tokens.cache.write'), 0) AS INTEGER)) AS cache_write
      FROM part
      JOIN message ON message.id = part.message_id AND message.session_id = part.session_id
      WHERE part.session_id IN (${sql.join(
        sessionIDs.map((id) => sql`${id}`),
        sql`,`,
      )})
        AND json_valid(part.data)
        AND json_extract(part.data, '$.type') = 'step-finish'
        AND json_extract(message.data, '$.role') = 'assistant'
    )
    SELECT
      sessionID,
      providerID,
      modelID,
      count(*) AS steps,
      coalesce(sum(cost), 0) AS cost,
      coalesce(sum(input), 0) AS input,
      coalesce(sum(output), 0) AS output,
      coalesce(sum(reasoning), 0) AS reasoning,
      coalesce(sum(cache_read), 0) AS read,
      coalesce(sum(cache_write), 0) AS write
    FROM step
    WHERE providerID IS NOT NULL AND modelID IS NOT NULL
    GROUP BY sessionID, providerID, modelID`

  const empty = () => ({
    steps: 0,
    cost: 0,
    tokens: {
      input: 0,
      output: 0,
      reasoning: 0,
      cache: { read: 0, write: 0 },
    },
  })

  // kilocode_change start - CannonBolt AG-029
  /** The usage of these rows together. */
  const sum = (rows: Row[]) => {
    const total = empty()
    for (const row of rows) {
      total.steps += row.steps
      total.cost += row.cost
      total.tokens.input += row.input
      total.tokens.output += row.output
      total.tokens.reasoning += row.reasoning
      total.tokens.cache.read += row.read
      total.tokens.cache.write += row.write
    }
    return total
  }

  /** The usage of each model, the most expensive first. */
  const byModel = (rows: Row[]): Model[] => {
    const groups = Map.groupBy(rows, (row) => JSON.stringify([row.providerID, row.modelID]))
    return [...groups.values()]
      .map((group) => ({ providerID: group[0].providerID, modelID: group[0].modelID, ...sum(group) }))
      .sort((a, b) => b.cost - a.cost || compare(a.providerID, b.providerID) || compare(a.modelID, b.modelID))
  }

  const compare = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0)
  // kilocode_change end

  export const get = Effect.fn("ModelUsage.get")(function* (sessionID: SessionID) {
    const { db } = yield* Database.Service
    const anchor = yield* db
      .get<Anchor>(sql`SELECT project_id AS projectID FROM session WHERE id = ${sessionID}`)
      .pipe(Effect.orDie)
    if (!anchor) return undefined

    const ancestors = yield* db
      .all<Ancestor>(
        sql`
        WITH RECURSIVE ancestor(id, parent_id) AS (
          SELECT id, parent_id
          FROM session
          WHERE id = ${sessionID} AND project_id = ${anchor.projectID}

          UNION

          SELECT parent.id, parent.parent_id
          FROM session AS parent
          JOIN ancestor AS child ON child.parent_id = parent.id
          WHERE parent.project_id = ${anchor.projectID}
        )
        SELECT id, parent_id AS parentID
        FROM ancestor`,
      )
      .pipe(Effect.orDie)
    const ids = new Set(ancestors.map((item) => item.id))
    const rootID = ancestors.find((item) => !item.parentID || !ids.has(item.parentID))?.id ?? sessionID
    const family = yield* db
      .all<{ id: SessionID; scoped: number; title: string; agent: string | null; created: number }>(
        // kilocode_change - CannonBolt AG-029: title, agent and created
        sql`
          WITH RECURSIVE family(id, scoped, title, agent, created) AS (
            SELECT id, id = ${sessionID}, title, agent, time_created
            FROM session
            WHERE id = ${rootID} AND project_id = ${anchor.projectID}

            UNION

            SELECT child.id, parent.scoped OR child.id = ${sessionID}, child.title, child.agent, child.time_created
            FROM session AS child
            JOIN family AS parent ON child.parent_id = parent.id
            WHERE child.project_id = ${anchor.projectID}
          )
          SELECT id, scoped, title, agent, created
          FROM family
          ORDER BY id`,
      )
      .pipe(Effect.orDie)
    const sessionIDs = family.map((item) => item.id)
    const subtree = new Set(family.filter((item) => item.scoped).map((item) => item.id))
    // kilocode_change start - CannonBolt AG-029: the same rows give the totals, each model and each sub-agent
    const rows = sessionIDs.length === 0 ? [] : yield* db.all<Row>(usageSql(sessionIDs)).pipe(Effect.orDie)
    const subagents = family
      .filter((item) => item.id !== rootID)
      .sort((a, b) => a.created - b.created || compare(a.id, b.id))
      .flatMap((item): Subagent[] => {
        const own = rows.filter((row) => row.sessionID === item.id)
        if (own.length === 0) return []
        const models = byModel(own).map((model) => ({ providerID: model.providerID, modelID: model.modelID }))
        return [
          { sessionID: item.id, title: item.title, ...(item.agent ? { agent: item.agent } : {}), ...sum(own), models },
        ]
      })

    // The existing totals cover the top-level tree; the header needs only the
    // requested session and its descendants, without parents or siblings.
    const sessionCost = rows.reduce((total, row) => total + (subtree.has(row.sessionID) ? row.cost : 0), 0)
    return {
      sessionIDs,
      sessionCost,
      totals: sum(rows),
      models: byModel(rows),
      ...(subagents.length ? { subagents } : {}),
    } satisfies Info
    // kilocode_change end
  })
}

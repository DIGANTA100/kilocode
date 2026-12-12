// kilocode_change - new file (CannonBolt AG-011): reverting an agent turn restores files in a folder
// without git, as the chat's Revert does. The same flow as "reports restored when historical patches
// restore a file" in revert.test.ts, there in a git repository.
import { LayerNode } from "@opencode-ai/core/effect/layer-node"
import { SessionProjector } from "@opencode-ai/core/session/projector"
import { describe, expect } from "bun:test"
import { Effect } from "effect"
import fs from "node:fs/promises"
import path from "node:path"
import { CrossSpawnSpawner } from "@opencode-ai/core/cross-spawn-spawner"
import { ProviderV2 } from "@opencode-ai/core/provider"
import { ModelV2 } from "@opencode-ai/core/model"
import { Instance } from "@/kilocode/instance"
import { SessionRevert } from "@/session/revert"
import { MessageID, PartID } from "@/session/schema"
import { Session } from "@/session/session"
import { Snapshot } from "@/snapshot"
import { provideTmpdirInstance } from "../../fixture/fixture"
import { testEffect } from "../../lib/effect"

const it = testEffect(
  LayerNode.compile(
    LayerNode.group([Session.node, SessionProjector.node, SessionRevert.node, Snapshot.node, CrossSpawnSpawner.node]),
  ),
)

describe("revert in a folder without git", () => {
  it.live(
    "an agent turn's edit, new file and deletion are undone",
    provideTmpdirInstance((dir) =>
      Effect.gen(function* () {
        expect(Instance.project.vcs).toBeUndefined()
        const sessions = yield* Session.Service
        const revert = yield* SessionRevert.Service
        const snapshot = yield* Snapshot.Service
        const session = yield* sessions.create({})
        const edited = path.join(dir, "notes.txt")
        const added = path.join(dir, "added.txt")
        const deleted = path.join(dir, "old.txt")
        const providerID = ProviderV2.ID.make("test")
        yield* Effect.promise(() => fs.writeFile(edited, "before"))
        yield* Effect.promise(() => fs.writeFile(deleted, "keep me"))

        const user = yield* sessions.updateMessage({
          id: MessageID.ascending(),
          sessionID: session.id,
          role: "user",
          agent: "default",
          model: { providerID, modelID: ModelV2.ID.make("test") },
          time: { created: Date.now() },
        })
        yield* sessions.updatePart({
          id: PartID.ascending(),
          messageID: user.id,
          sessionID: session.id,
          type: "text",
          text: "tidy the notes",
        })
        const assistant = yield* sessions.updateMessage({
          id: MessageID.ascending(),
          sessionID: session.id,
          role: "assistant",
          parentID: user.id,
          mode: "default",
          agent: "default",
          path: { cwd: dir, root: dir },
          cost: 0,
          tokens: { input: 0, output: 0, reasoning: 0, cache: { read: 0, write: 0 } },
          modelID: ModelV2.ID.make("test"),
          providerID,
          time: { created: Date.now() },
          finish: "end_turn",
        })

        // The step, recorded as the processor records it: a checkpoint before, the changes, one after.
        const before = yield* snapshot.track()
        if (!before) throw new Error("expected a checkpoint in a folder without git")
        yield* Effect.promise(() => fs.writeFile(edited, "after"))
        yield* Effect.promise(() => fs.writeFile(added, "new"))
        yield* Effect.promise(() => fs.rm(deleted))
        const after = yield* snapshot.track()
        if (!after) throw new Error("expected a checkpoint in a folder without git")
        const patch = yield* snapshot.patch(before)
        yield* sessions.updatePart({
          id: PartID.ascending(),
          messageID: assistant.id,
          sessionID: session.id,
          type: "step-start",
          snapshot: before,
        })
        yield* sessions.updatePart({
          id: PartID.ascending(),
          messageID: assistant.id,
          sessionID: session.id,
          type: "step-finish",
          reason: "stop",
          snapshot: after,
          cost: 0,
          tokens: { input: 0, output: 0, reasoning: 0, cache: { read: 0, write: 0 } },
        })
        yield* sessions.updatePart({
          id: PartID.ascending(),
          messageID: assistant.id,
          sessionID: session.id,
          type: "patch",
          hash: patch.hash,
          files: patch.files,
        })

        const result = yield* revert.revert({ sessionID: session.id, messageID: user.id })

        expect(result.revert?.workspace).toBe("restored")
        expect(yield* Effect.promise(() => fs.readFile(edited, "utf8"))).toBe("before")
        expect(yield* Effect.promise(() => fs.readFile(deleted, "utf8"))).toBe("keep me")
        expect(
          yield* Effect.promise(() =>
            fs
              .stat(added)
              .then(() => true)
              .catch(() => false),
          ),
        ).toBe(false)

        // And redo puts the turn's changes back.
        yield* revert.unrevert({ sessionID: session.id })
        expect(yield* Effect.promise(() => fs.readFile(edited, "utf8"))).toBe("after")
        expect(yield* Effect.promise(() => fs.readFile(added, "utf8"))).toBe("new")
      }),
    ),
  )
})

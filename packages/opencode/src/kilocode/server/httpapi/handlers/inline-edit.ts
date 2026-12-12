// kilocode_change - new file (CannonBolt AG-016): handles the inline edit and quick ask route.
import { Effect } from "effect"
import { HttpApiBuilder } from "effect/unstable/httpapi"
import { EffectBridge } from "@/effect/bridge"
import { InstanceHttpApi } from "@/server/routes/instance/httpapi/api"
import { inlineEdit } from "@/kilocode/inline-edit"
import { InlineEditFailedError, InlineEditPayload } from "../groups/inline-edit"

export const inlineEditHandlers = HttpApiBuilder.group(InstanceHttpApi, "inline-edit", (handlers) =>
  Effect.gen(function* () {
    const generate = Effect.fn("InlineEditHttpApi.generate")(function* (ctx: {
      payload: typeof InlineEditPayload.Type
    }) {
      const text = yield* EffectBridge.fromPromise(() => inlineEdit(ctx.payload)).pipe(
        Effect.catchDefect((defect) =>
          defect instanceof Error
            ? Effect.fail(new InlineEditFailedError({ message: defect.message }))
            : Effect.die(defect),
        ),
      )
      return { text }
    })

    return handlers.handle("generate", generate)
  }),
)

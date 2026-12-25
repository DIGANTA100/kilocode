// kilocode_change - new file (CannonBolt AG-029): what each sub-agent of the session used, and on which model.
import { For, Show, type Component } from "solid-js"
import { useProvider } from "../../context/provider"
import { modelUsageName, subagentTitle } from "../../context/model-usage"
import type { SessionModelUsage } from "../../types/messages"

interface SubagentUsageProps {
  subagents?: SessionModelUsage["subagents"]
  count: (value: number) => string
  cost: (value: number) => string
}

export const SubagentUsage: Component<SubagentUsageProps> = (props) => {
  const provider = useProvider()
  return (
    <Show when={props.subagents?.length}>
      <section class="task-header-usage-provider" data-slot="subagent-usage">
        <h4>Sub-agents</h4>
        <For each={props.subagents}>
          {(item) => (
            <div class="task-header-usage-model">
              <div class="task-header-usage-model-name" title={item.title}>
                {subagentTitle(item.title)}
              </div>
              <div class="task-header-usage-meta">
                {[item.agent, item.models.map((model) => modelUsageName(model, provider.providers())).join(", ")]
                  .filter(Boolean)
                  .join(" · ")}
              </div>
              <div class="task-header-usage-meta">
                {item.steps} {item.steps === 1 ? "step" : "steps"} · {props.cost(item.cost)}
              </div>
              <div class="task-header-usage-meta">
                In {props.count(item.tokens.input)} · Out {props.count(item.tokens.output)} · Cache R{" "}
                {props.count(item.tokens.cache.read)}
              </div>
            </div>
          )}
        </For>
      </section>
    </Show>
  )
}

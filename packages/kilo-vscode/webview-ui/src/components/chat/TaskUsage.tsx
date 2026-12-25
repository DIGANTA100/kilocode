import type { Component } from "solid-js"
import { For, Show, createMemo } from "solid-js"
import { Collapsible } from "@kilocode/kilo-ui/collapsible"
import { Icon } from "@kilocode/kilo-ui/icon"
import { useLanguage } from "../../context/language"
import { useProvider } from "../../context/provider"
import type { SessionModelUsage } from "../../types/messages"
import { cacheRate, groupModelUsage, modelUsageName, type TokenSummary } from "../../context/model-usage"
import { formatCompactCount } from "../../utils/format"
// kilocode_change start - CannonBolt AG-017: the session's Gateway-Lite totals
import { GatewaySessionUsage } from "./GatewaySessionUsage"
import { gatewayTaskIds } from "../../context/gateway-task-usage"
import { SubagentUsage } from "./SubagentUsage" // CannonBolt AG-029
// kilocode_change end

interface TaskUsageProps {
  tokens: TokenSummary
  usage?: SessionModelUsage
  defaultOpen?: boolean
  sessionID?: string // kilocode_change - CannonBolt AG-017
}

export const TaskUsage: Component<TaskUsageProps> = (props) => {
  const language = useLanguage()
  const provider = useProvider()
  const groups = createMemo(() => groupModelUsage(props.usage?.models ?? [], provider.providers()))
  // kilocode_change start - CannonBolt AG-017: the session's Gateway-Lite totals, if it used Gateway-Lite
  const gateway = createMemo(() =>
    props.sessionID
      ? { ids: gatewayTaskIds(props.sessionID, props.usage), steps: props.usage?.totals.steps ?? 0 }
      : undefined,
  )
  // kilocode_change end
  const money = createMemo(
    () =>
      new Intl.NumberFormat(language.locale(), {
        style: "currency",
        currency: "USD",
        minimumFractionDigits: 2,
        maximumFractionDigits: 6,
      }),
  )

  const number = formatCompactCount
  const count = (value: number) => value.toLocaleString(language.locale())
  const cost = (input: number) => {
    const value = Math.max(0, Number.isFinite(input) ? input : 0)
    if (value > 0 && value < 0.000001) return "<$0.000001"
    return money().format(value)
  }
  const renderSummary = () => (
    <>
      <span class="task-header-tokens-label">Tokens</span>
      <Show when={props.tokens.input > 0}>
        <span class="task-header-tokens-value">
          <Icon name="arrow-up" size="small" />
          {number(props.tokens.input)}
        </span>
      </Show>
      <Show when={props.tokens.cached > 0}>
        <span class="task-header-tokens-value">
          <Icon name="arrow-up" size="small" />
          cache {number(props.tokens.cached)}
        </span>
      </Show>
      <Show when={props.tokens.output > 0}>
        <span class="task-header-tokens-value">
          <Icon name="arrow-down-to-line" size="small" />
          {number(props.tokens.output)}
        </span>
      </Show>
    </>
  )

  return (
    <Show when={props.usage?.models.length} fallback={<div class="task-header-tokens">{renderSummary()}</div>}>
      <Collapsible variant="ghost" class="task-header-usage tool-collapsible" defaultOpen={props.defaultOpen}>
        <Collapsible.Trigger class="task-header-usage-trigger">
          <span class="task-header-tokens">{renderSummary()}</span>
          <Collapsible.Arrow />
        </Collapsible.Trigger>
        <Collapsible.Content>
          <div class="task-header-usage-detail">
            <For each={groups()}>
              {(group) => (
                <section class="task-header-usage-provider">
                  <h4>{group.providerName}</h4>
                  <For each={group.models}>
                    {(model) => (
                      <div class="task-header-usage-model">
                        <div class="task-header-usage-model-name" title={`${model.providerID}/${model.modelID}`}>
                          {modelUsageName(model, provider.providers())}
                        </div>
                        <div class="task-header-usage-meta">
                          {model.steps} {model.steps === 1 ? "step" : "steps"} · {cost(model.cost)}
                        </div>
                        <div class="task-header-usage-meta">
                          In {count(model.tokens.input)} · Out {count(model.tokens.output)} · Reason{" "}
                          {count(model.tokens.reasoning)}
                        </div>
                        <div class="task-header-usage-meta">
                          Cache R {count(model.tokens.cache.read)} · W {count(model.tokens.cache.write)} · Hit Rate{" "}
                          {cacheRate(model)}
                        </div>
                      </div>
                    )}
                  </For>
                </section>
              )}
            </For>
            {/* kilocode_change - CannonBolt AG-029 */}
            <SubagentUsage subagents={props.usage?.subagents} count={count} cost={cost} />
            {/* kilocode_change - CannonBolt AG-017 */}
            <Show when={gateway()}>{(info) => <GatewaySessionUsage ids={info().ids} steps={info().steps} />}</Show>
          </div>
        </Collapsible.Content>
      </Collapsible>
    </Show>
  )
}

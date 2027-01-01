/** @jsxImportSource solid-js */
// kilocode_change - new file (CannonBolt GW-026): the daily and monthly budget. Gateway-Lite holds and enforces it.
import { Icon } from "@kilocode/kilo-ui/icon"
import { For, Show, createEffect, createMemo, createSignal, on } from "solid-js"
import { budgetText, formatUsd, limitText, parseLimit, type Budget } from "./budget"
import type { GatewayClient } from "./gateway-client"
import { Toggle } from "./parts"
import type { GatewayProvider } from "./types"

type Connected = Pick<GatewayProvider, "id" | "friendlyName" | "accounts">

export function BudgetCard(props: { client: GatewayClient; providers: Connected[]; refreshed?: unknown }) {
  const [budget, setBudget] = createSignal<Budget>()
  const [daily, setDaily] = createSignal("")
  const [monthly, setMonthly] = createSignal("")
  const [action, setAction] = createSignal<Budget["action"]>("warn")
  const [saving, setSaving] = createSignal(false)
  const [failed, setFailed] = createSignal("")

  const fill = (next: Budget) => {
    setBudget(next)
    setDaily(limitText(next.daily))
    setMonthly(limitText(next.monthly))
    setAction(next.action)
  }
  const edited = createMemo(() => {
    const saved = budget()
    if (!saved) return false
    return parseLimit(daily()) !== saved.daily || parseLimit(monthly()) !== saved.monthly || action() !== saved.action
  })

  // Read again with the page's figures. What you are typing stays; a gateway from before GW-026 shows no card.
  const load = async () => {
    const next = await props.client.request<Budget>("budget.get").catch(() => undefined)
    if (!next || typeof next.todayUsd !== "number" || saving()) return
    if (edited()) setBudget(next)
    else fill(next)
  }
  createEffect(
    on(
      () => props.refreshed,
      () => void load(),
    ),
  )

  const save = async (change: Partial<Pick<Budget, "daily" | "monthly" | "action" | "free">>) => {
    setSaving(true)
    setFailed("")
    try {
      const next = await props.client.request<Budget>("budget.set", { payload: change })
      if (change.free) setBudget(next)
      else fill(next)
    } catch (error) {
      setFailed(error instanceof Error ? error.message : String(error))
    } finally {
      setSaving(false)
    }
  }
  const submit = (event: Event) => {
    event.preventDefault()
    const limits = { daily: parseLimit(daily()), monthly: parseLimit(monthly()) }
    if (limits.daily === undefined || limits.monthly === undefined || !edited() || saving()) return
    void save({ daily: limits.daily, monthly: limits.monthly, action: action() })
  }

  /** Connected with a key whose answers cost money, unless its plan is free. */
  const keyed = () =>
    props.providers.filter(
      (provider) =>
        (budget()?.billing[provider.id] ?? "included") !== "included" &&
        provider.accounts.some((account) => account.hasKey),
    )
  const mark = (id: string, free: boolean) => {
    const others = (budget()?.free ?? []).filter((other) => other !== id)
    void save({ free: free ? [...others, id] : others })
  }

  const meter = (label: string, spent: number, limit: number | null) => {
    const share = limit === null ? 0 : Math.min(1, spent / limit)
    return (
      <div class="am-cc-budget-meter">
        <span class="am-cc-budget-label">{label}</span>
        <span>
          <strong>{formatUsd(spent)}</strong>
          <Show when={limit !== null}> of {formatUsd(limit ?? 0)}</Show>
        </span>
        <Show when={limit !== null}>
          <span
            class="am-cc-budget-bar"
            classList={{ "am-cc-budget-near": share >= 0.8 && share < 1, "am-cc-budget-reached": share >= 1 }}
            role="meter"
            aria-label={`${label}: share of the budget used`}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={Math.floor(share * 100)}
          >
            <span style={{ width: `${share * 100}%` }} />
          </span>
        </Show>
      </div>
    )
  }
  const field = (label: string, value: () => string, change: (text: string) => void) => (
    <label class="am-cc-field" classList={{ "am-cc-field-bad": parseLimit(value()) === undefined }}>
      <span>{label}</span>
      <span class="am-cc-affix">
        <span>$</span>
        <input
          type="text"
          inputmode="decimal"
          placeholder="No limit"
          value={value()}
          aria-invalid={parseLimit(value()) === undefined}
          onInput={(event) => change(event.currentTarget.value)}
        />
      </span>
      <Show when={parseLimit(value()) === undefined}>
        <span class="am-cc-field-error">Enter an amount such as 5 or 12.50.</span>
      </Show>
    </label>
  )

  return (
    <Show when={budget()}>
      {(saved) => (
        <section class="am-cc-card">
          <header class="am-cc-card-head">
            <div>
              <h3>Budget</h3>
              <p>{budgetText(saved())}</p>
            </div>
          </header>
          <div class="am-cc-budget-meters">
            {meter("Today", saved().todayUsd, saved().daily)}
            {meter("This month", saved().monthUsd, saved().monthly)}
          </div>
          <form class="am-cc-budget-form" onSubmit={submit}>
            {field("Daily limit", daily, setDaily)}
            {field("Monthly limit", monthly, setMonthly)}
            <div class="am-cc-field">
              <span>When it is used up</span>
              <div class="am-cc-segment" role="radiogroup" aria-label="When it is used up">
                <For
                  each={
                    [
                      ["warn", "Only warn"],
                      ["block", "Stop paid models"],
                    ] as Array<[Budget["action"], string]>
                  }
                >
                  {([id, label]) => (
                    <button
                      type="button"
                      role="radio"
                      aria-checked={action() === id}
                      classList={{ "am-cc-segment-on": action() === id }}
                      onClick={() => setAction(id)}
                    >
                      {label}
                    </button>
                  )}
                </For>
              </div>
            </div>
            {/* The empty label keeps the button level with the fields, also while one of them shows an error. */}
            <div class="am-cc-field">
              <span aria-hidden="true">&nbsp;</span>
              <button
                type="submit"
                class="am-cc-btn am-cc-btn-primary"
                disabled={
                  saving() || !edited() || parseLimit(daily()) === undefined || parseLimit(monthly()) === undefined
                }
              >
                Save budget
              </button>
            </div>
          </form>
          <Show when={keyed().length > 0}>
            <div class="am-cc-budget-free">
              <p>
                <strong>Keys on a free plan.</strong> The provider doesn't tell CannonBolt which plan a key is on. Turn
                on the ones that cost you nothing.
              </p>
              <For each={keyed()}>
                {(provider) => (
                  <span class="am-cc-budget-key">
                    <Toggle
                      checked={saved().billing[provider.id] === "free"}
                      label={`${provider.friendlyName} is on a free plan`}
                      disabled={saving()}
                      onChange={(free) => mark(provider.id, free)}
                    />
                    {provider.friendlyName}
                  </span>
                )}
              </For>
            </div>
          </Show>
          <p class="am-cc-footnote">
            Amounts are estimates from list prices, or what OpenRouter reports. The provider's bill is what counts.
          </p>
          <Show when={failed()}>
            <div class="am-cc-notice am-cc-notice-bad" role="alert">
              <Icon name="warning" size="small" />
              <span>The budget was not changed. {failed()}</span>
            </div>
          </Show>
        </section>
      )}
    </Show>
  )
}

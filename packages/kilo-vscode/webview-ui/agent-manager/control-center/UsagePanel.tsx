/** @jsxImportSource solid-js */
/** Usage: what agents sent through Gateway-Lite, what it cost and how it was served. */
import { For, Show, createEffect, createMemo, createSignal, on, onCleanup, onMount, type Component, type JSX } from "solid-js"
import { Icon } from "@kilocode/kilo-ui/icon"
import {
  cachedNote,
  cachedShare,
  comboModelId,
  formatClock,
  formatCount,
  formatLatency,
  formatPercent,
  maskedNote,
  pointLabel,
  rangeTitle,
  rateTone,
  rowParts,
  type Tone,
} from "./format"
import { formatUsd, spendText, unpricedNote } from "./budget" // kilocode_change (CannonBolt GW-026)
import { BudgetCard } from "./BudgetCard" // kilocode_change (CannonBolt GW-026)
import type { GatewayClient } from "./gateway-client"
import { PrivacyCard } from "./PrivacyCard"
import { ConfirmDialog, EmptyState, NoticeBar, PanelHeader, RangeTabs, Skeleton, createNotice } from "./parts"
import type { Combo, GatewayProvider, UsageEvent, UsagePoint, UsageRange, UsageRow, UsageSummary } from "./types"

type Breakdown = "provider" | "model" | "combo" | "account"
type StatusFilter = "all" | "ok" | "error"
type ChartMetric = "requests" | "tokens" | "spend" // kilocode_change (CannonBolt GW-026): spend

const REFRESH_MS = 30_000
const LOG_LIMIT = 100
const messageOf = (error: unknown) => (error instanceof Error ? error.message : String(error))
const toneClasses = (tone: Tone) => ({
  "am-cc-tone-good": tone === "good",
  "am-cc-tone-warn": tone === "warn",
  "am-cc-tone-bad": tone === "bad",
  "am-cc-tone-muted": tone === "muted",
})

export const UsagePanel: Component<{ client: GatewayClient; combos: Combo[]; providers: GatewayProvider[] }> = (props) => {
  const [range, setRange] = createSignal<UsageRange>("7d")
  const [summary, setSummary] = createSignal<UsageSummary>()
  const [events, setEvents] = createSignal<UsageEvent[]>([])
  const [loadError, setLoadError] = createSignal("")
  const [loading, setLoading] = createSignal(false)
  const [breakdown, setBreakdown] = createSignal<Breakdown>("provider")
  const [status, setStatus] = createSignal<StatusFilter>("all")
  const [comboFilter, setComboFilter] = createSignal("")
  const [providerFilter, setProviderFilter] = createSignal("")
  const [metric, setMetric] = createSignal<ChartMetric>("requests")
  const [confirmReset, setConfirmReset] = createSignal(false)
  const [resetting, setResetting] = createSignal(false)
  const [notice, showNotice] = createNotice()

  const providerName = (id: string) => props.providers.find((provider) => provider.id === id)?.friendlyName ?? id
  const comboName = (id: string) => props.combos.find((combo) => combo.id === id)?.name

  // kilocode_change - CannonBolt: "Try again" also starts a Gateway-Lite that failed to start (core src/gateway.js)
  const loadSummary = async (retry = false) => {
    try {
      const payload = { range: range(), ...(retry ? { retry } : {}) }
      setSummary(await props.client.request<UsageSummary>("usage.summary", { payload }))
      setLoadError("")
    } catch (error) {
      setLoadError(messageOf(error))
    }
  }
  const loadEvents = async () => {
    try {
      setEvents(
        await props.client.request<UsageEvent[]>("usage.requests", {
          payload: { limit: LOG_LIMIT, status: status(), combo: comboFilter(), provider: providerFilter() },
        }),
      )
    } catch {
      // The summary reports a gateway that cannot be reached; the log keeps its last rows.
    }
  }
  const refresh = async () => {
    setLoading(true)
    await Promise.all([loadSummary(), loadEvents()])
    setLoading(false)
  }
  // The log waits for the start that the summary asks for.
  const retry = async () => {
    setLoading(true)
    await loadSummary(true)
    await loadEvents()
    setLoading(false)
  }
  onMount(() => void refresh())
  createEffect(on(range, () => void loadSummary(), { defer: true }))
  createEffect(on([status, comboFilter, providerFilter], () => void loadEvents(), { defer: true }))
  const timer = setInterval(() => {
    if (document.visibilityState === "visible") void refresh()
  }, REFRESH_MS)
  onCleanup(() => clearInterval(timer))

  const reset = async () => {
    setResetting(true)
    try {
      await props.client.request("usage.reset")
      setConfirmReset(false)
      await refresh()
      showNotice({ tone: "good", text: "Usage statistics start over from now. Quotas and combos were kept." })
    } catch (error) {
      setConfirmReset(false)
      showNotice({ tone: "bad", text: messageOf(error) })
    } finally {
      setResetting(false)
    }
  }

  const totals = () => summary()?.totals
  const empty = () => (totals()?.requests ?? 0) === 0
  const rows = createMemo<UsageRow[]>(() => {
    const data = summary()
    if (!data) return []
    return breakdown() === "provider" ? data.byProvider : breakdown() === "model" ? data.byModel : breakdown() === "combo" ? data.byCombo : data.byAccount
  })
  const filterProviders = createMemo(() => {
    const ids = new Set([...(summary()?.byProvider.map((row) => row.id) ?? []), ...props.providers.map((provider) => provider.id)])
    return [...ids].sort((a, b) => providerName(a).localeCompare(providerName(b)))
  })

  const rowName = (row: UsageRow): JSX.Element => {
    if (breakdown() === "provider") return <span class="am-cc-cell-name"><strong>{providerName(row.id)}</strong></span>
    if (breakdown() === "model") {
      const [provider, model] = rowParts(row.id, "model")
      return <span class="am-cc-cell-name"><code>{model}</code><small>{providerName(provider)}</small></span>
    }
    if (breakdown() === "account") {
      const [provider, account] = rowParts(row.id, "account")
      return <span class="am-cc-cell-name"><strong>{account}</strong><small>{providerName(provider)}</small></span>
    }
    const name = comboName(row.id)
    return <span class="am-cc-cell-name"><strong>{name ?? row.id}</strong><small>{name ? comboModelId(row.id) : "Deleted combo"}</small></span>
  }

  return (
    <div class="am-cc-panel">
      <PanelHeader title="Usage" summary="Every request agents sent through Gateway-Lite: how it was served, what it cost in tokens, and when a step had to fail over.">
        <RangeTabs value={range()} onChange={setRange} />
        <button type="button" class="am-cc-icon-btn am-cc-icon-btn-boxed" aria-label="Refresh" title="Refresh" disabled={loading()} onClick={refresh}>
          <Icon name="refresh" size="small" />
        </button>
        <button type="button" class="am-cc-btn am-cc-btn-quiet am-cc-btn-danger-quiet" disabled={empty() && !events().length} onClick={() => setConfirmReset(true)}>
          <Icon name="reset" size="small" />Reset
        </button>
      </PanelHeader>
      <NoticeBar notice={notice()} onDismiss={() => showNotice(undefined)} />
      <div class="am-cc-scroll">
        <Show when={summary() || loadError()} fallback={<Skeleton rows={4} />}>
          <Show
            when={summary()}
            fallback={
              <EmptyState art="error" title="Usage could not be loaded" body={loadError()}>
                <button type="button" class="am-cc-btn" onClick={() => void retry()}>Try again</button>
              </EmptyState>
            }
          >
            {(data) => (
              <div class="am-cc-usage">
                <Show when={loadError()}>
                  <div class="am-cc-notice am-cc-notice-bad" role="alert"><Icon name="warning" size="small" /><span>{loadError()} Showing the last figures received.</span></div>
                </Show>
                <Show when={data().recording === false}>
                  <div class="am-cc-notice" role="status">
                    <Icon name="circle-ban-sign" size="small" />
                    <span>Usage recording is switched off for this install, so new requests are not counted. Anything below was recorded before.</span>
                  </div>
                </Show>
                <div class="am-cc-kpis">
                  <Kpi label="Requests" value={formatCount(data().totals.requests)} detail={!data().totals.requests ? "Nothing in this range" : data().totals.failures ? `${formatCount(data().totals.failures)} failed` : "No failures"} />
                  <Kpi
                    label="Success rate"
                    value={data().totals.requests ? formatPercent(data().totals.successRate) : "—"}
                    detail={`${formatCount(data().totals.successes)} answered`}
                    tone={rateTone(data().totals.successRate, data().totals.requests)}
                  />
                  <Kpi label="Median latency" value={formatLatency(data().totals.p50LatencyMs)} detail={`p95 ${formatLatency(data().totals.p95LatencyMs)}`} />
                  <Kpi
                    label="Tokens"
                    value={`${data().totals.estimatedShare > 0 ? "≈ " : ""}${formatCount(data().totals.tokensIn + data().totals.tokensOut)}`}
                    detail={`${formatCount(data().totals.tokensIn)} in · ${formatCount(data().totals.tokensOut)} out`}
                  />
                  {/* kilocode_change start (CannonBolt GW-026) */}
                  <Show when={data().totals.costUsd !== undefined}>
                    <Kpi
                      label="Spend"
                      value={spendText(data().totals.costUsd ?? 0, data().totals.unpriced ?? 0)}
                      detail={
                        (data().totals.unpriced ?? 0) > 0
                          ? `${formatCount(data().totals.unpriced ?? 0)} with no known price`
                          : "estimated from list prices"
                      }
                    />
                  </Show>
                  {/* kilocode_change end */}
                  <Kpi
                    label="Failed over"
                    value={data().totals.requests ? formatPercent(data().totals.failoverRate) : "—"}
                    detail={!data().totals.requests ? "Nothing in this range" : data().totals.failovers ? `${formatCount(data().totals.failovers)} step changes` : "Every request served first time"}
                  />
                  <Show when={data().totals.tokensSaved > 0}>
                    <Kpi label="Tokens saved" value={formatCount(data().totals.tokensSaved)} detail="by prompt compression" tone="good" />
                  </Show>
                  <Show when={cachedShare(data().totals.cachedTokensIn, data().totals.tokensIn)}>
                    {(share) => (
                      <Kpi
                        label="Prompt cache"
                        value={formatPercent(share())}
                        detail={`${formatCount(data().totals.cachedTokensIn ?? 0)} of ${formatCount(data().totals.tokensIn)} tokens in`}
                        tone="good"
                      />
                    )}
                  </Show>
                  <Show when={(data().totals.cacheHits ?? 0) > 0}>
                    <Kpi
                      label="Cache hits"
                      value={formatCount(data().totals.cacheHits ?? 0)}
                      detail={`${formatCount(data().totals.cacheSavedTokens ?? 0)} tokens not spent again`}
                      tone="good"
                    />
                  </Show>
                </div>
                <Show when={data().totals.estimatedShare > 0}>
                  <p class="am-cc-footnote">
                    ≈ {formatPercent(data().totals.estimatedShare)} of requests had their tokens estimated from text length because the provider did not report them.
                  </p>
                </Show>

                <Show
                  when={!empty()}
                  fallback={
                    <EmptyState art="usage" title="No requests in this range" body="Usage appears here as soon as an agent sends a request through a provider model or a combo." />
                  }
                >
                <section class="am-cc-card">
                  <header class="am-cc-card-head">
                    <div>
                      <h3>{metric() === "requests" ? "Requests" : metric() === "spend" ? "Spend" : "Tokens"}</h3>
                      <p>{rangeTitle(data().range)}</p>
                    </div>
                    <div class="am-cc-legend">
                      <Show
                        when={metric() === "requests"}
                        fallback={metric() === "spend" ? undefined : <><span><i class="am-cc-swatch-in" />Input</span><span><i class="am-cc-swatch-out" />Output</span></>}
                      >
                        <span><i class="am-cc-swatch-ok" />Answered</span>
                        <span><i class="am-cc-swatch-fail" />Failed</span>
                      </Show>
                    </div>
                    <div class="am-cc-segment" role="radiogroup" aria-label="Chart">
                      <button type="button" role="radio" aria-checked={metric() === "requests"} classList={{ "am-cc-segment-on": metric() === "requests" }} onClick={() => setMetric("requests")}>
                        Requests
                      </button>
                      <button type="button" role="radio" aria-checked={metric() === "tokens"} classList={{ "am-cc-segment-on": metric() === "tokens" }} onClick={() => setMetric("tokens")}>
                        Tokens
                      </button>
                      {/* kilocode_change start (CannonBolt GW-026) */}
                      <Show when={data().totals.costUsd !== undefined}>
                        <button type="button" role="radio" aria-checked={metric() === "spend"} classList={{ "am-cc-segment-on": metric() === "spend" }} onClick={() => setMetric("spend")}>
                          Spend
                        </button>
                      </Show>
                      {/* kilocode_change end */}
                    </div>
                  </header>
                  <UsageChart series={data().series} metric={metric()} />
                </section>

                  <section class="am-cc-card">
                    <header class="am-cc-card-head">
                      <div>
                        <h3>Breakdown</h3>
                        <p>Who served the requests in this range.</p>
                      </div>
                      <div class="am-cc-segment" role="tablist" aria-label="Break down by">
                        <For each={[["provider", "Providers"], ["model", "Models"], ["combo", "Combos"], ["account", "Accounts"]] as Array<[Breakdown, string]>}>
                          {([id, label]) => (
                            <button type="button" role="tab" aria-selected={breakdown() === id} classList={{ "am-cc-segment-on": breakdown() === id }} onClick={() => setBreakdown(id)}>
                              {label}
                            </button>
                          )}
                        </For>
                      </div>
                    </header>
                    <Show when={rows().length} fallback={<p class="am-cc-table-empty">{breakdown() === "combo" ? "No request went through a combo in this range." : "Nothing to show for this range."}</p>}>
                      <div class="am-cc-table-wrap">
                        <table class="am-cc-table">
                          <thead>
                            <tr>
                              <th>Name</th>
                              <th class="am-cc-num">Requests</th>
                              <th class="am-cc-num">Success</th>
                              <th class="am-cc-num">Avg latency</th>
                              <th class="am-cc-num">Tokens</th>
                              <Show when={data().totals.costUsd !== undefined}><th class="am-cc-num">Spend</th></Show>{/* kilocode_change (CannonBolt GW-026) */}
                              <th class="am-cc-num">Failed over</th>
                            </tr>
                          </thead>
                          <tbody>
                            <For each={rows()}>
                              {(row) => (
                                <tr>
                                  <td>{rowName(row)}</td>
                                  <td class="am-cc-num">
                                    <span class="am-cc-share">
                                      <span class="am-cc-share-bar"><span style={{ width: `${Math.max(2, Math.round(row.share * 100))}%` }} /></span>
                                      {formatCount(row.requests)}
                                    </span>
                                  </td>
                                  <td class="am-cc-num" classList={toneClasses(rateTone(row.successRate, row.requests))}>{formatPercent(row.successRate)}</td>
                                  <td class="am-cc-num">{formatLatency(row.avgLatencyMs)}</td>
                                  <td
                                    class="am-cc-num"
                                    title={
                                      cachedNote(row.cachedTokensIn, row.tokensIn)
                                        ? `Tokens in: ${cachedNote(row.cachedTokensIn, row.tokensIn)} from the provider's prompt cache`
                                        : undefined
                                    }
                                  >
                                    {formatCount(row.tokensIn + row.tokensOut)}
                                    <Show when={cachedShare(row.cachedTokensIn, row.tokensIn)}>
                                      {(share) => <span class="am-cc-muted"> · {formatPercent(share())} cached</span>}
                                    </Show>
                                  </td>
                                  {/* kilocode_change start (CannonBolt GW-026) */}
                                  <Show when={data().totals.costUsd !== undefined}>
                                    <td class="am-cc-num" title={unpricedNote(row.unpriced ?? 0)}>{spendText(row.costUsd ?? 0, row.unpriced ?? 0)}</td>
                                  </Show>
                                  {/* kilocode_change end */}
                                  <td class="am-cc-num">{row.failoverRate > 0 ? formatPercent(row.failoverRate) : "—"}</td>
                                </tr>
                              )}
                            </For>
                          </tbody>
                        </table>
                      </div>
                    </Show>
                  </section>
                </Show>

                <BudgetCard client={props.client} providers={props.providers} refreshed={data()} />{/* kilocode_change (CannonBolt GW-026) */}
                <PrivacyCard client={props.client} />

                <section class="am-cc-card">
                  <header class="am-cc-card-head">
                    <div>
                      <h3>Recent requests</h3>
                      <p>The last {LOG_LIMIT} requests, newest first. Prompts and replies are never stored.</p>
                    </div>
                    <div class="am-cc-filters">
                      <div class="am-cc-segment" role="radiogroup" aria-label="Status">
                        <For each={[["all", "All"], ["ok", "Answered"], ["error", "Failed"]] as Array<[StatusFilter, string]>}>
                          {([id, label]) => (
                            <button type="button" role="radio" aria-checked={status() === id} classList={{ "am-cc-segment-on": status() === id }} onClick={() => setStatus(id)}>
                              {label}
                            </button>
                          )}
                        </For>
                      </div>
                      <select class="am-cc-select" aria-label="Combo" value={comboFilter()} onChange={(event) => setComboFilter(event.currentTarget.value)}>
                        <option value="" selected={comboFilter() === ""}>All combos</option>
                        <For each={props.combos}>{(combo) => <option value={combo.id} selected={comboFilter() === combo.id}>{combo.name}</option>}</For>
                      </select>
                      <select class="am-cc-select" aria-label="Provider" value={providerFilter()} onChange={(event) => setProviderFilter(event.currentTarget.value)}>
                        <option value="" selected={providerFilter() === ""}>All providers</option>
                        <For each={filterProviders()}>{(id) => <option value={id} selected={providerFilter() === id}>{providerName(id)}</option>}</For>
                      </select>
                    </div>
                  </header>
                  <Show when={events().length} fallback={<p class="am-cc-table-empty">No request matches these filters.</p>}>
                    <div class="am-cc-table-wrap">
                      <table class="am-cc-table am-cc-log">
                        <thead>
                          <tr>
                            <th>Time</th>
                            <th>Requested</th>
                            <th>Served by</th>
                            <th>Result</th>
                            <th class="am-cc-num">Latency</th>
                            <th class="am-cc-num">Tokens in → out</th>
                          </tr>
                        </thead>
                        <tbody>
                          <For each={events()}>
                            {(event) => (
                              <tr classList={{ "am-cc-log-failed": !event.ok && !event.cancelled }}>
                                <td class="am-cc-log-time" title={new Date(event.at).toLocaleString()}>{formatClock(event.at)}</td>
                                <td>
                                  <Show when={event.combo} fallback={<code class="am-cc-log-model">{event.requested}</code>}>
                                    <span class="am-cc-chip am-cc-chip-gold">{comboName(event.combo!) ?? event.combo}</span>
                                  </Show>
                                </td>
                                <td>
                                  <Show when={event.provider} fallback={<span class="am-cc-muted">Not routed</span>}>
                                    <span class="am-cc-cell-name">
                                      <span>
                                        {providerName(event.provider!)}
                                        <Show when={event.step !== undefined}> · step {(event.step ?? 0) + 1}</Show>
                                      </span>
                                      <small>
                                        <code>{event.model}</code>
                                        <Show when={event.account}> · {event.account}</Show>
                                      </small>
                                    </span>
                                  </Show>
                                </td>
                                <td>
                                  <span class="am-cc-result">
                                    <span
                                      class="am-cc-pill"
                                      classList={toneClasses(event.cancelled ? "muted" : event.ok ? "good" : "bad")}
                                    >
                                      {event.cancelled ? "Stopped" : event.ok ? "Answered" : "Failed"}
                                    </span>
                                    <Show when={event.failovers > 0}>
                                      <span class="am-cc-failover" title="Steps or accounts that failed before this answer">
                                        <Icon name="refresh" size="small" />
                                        {event.failovers}
                                      </span>
                                    </Show>
                                    <Show when={event.stream}><span class="am-cc-muted" title="Streamed answer">stream</span></Show>
                                    <Show when={event.cached}>
                                      <span
                                        class="am-cc-muted"
                                        title="Answered from the response cache: no provider was asked"
                                      >
                                        cached
                                      </span>
                                    </Show>
                                    <Show when={maskedNote(event.masked)}>
                                      {(note) => (
                                        <span
                                          class="am-cc-muted"
                                          title={`Kept out of the prompt: ${note().kinds}. The provider saw placeholders.`}
                                        >
                                          {note().text}
                                        </span>
                                      )}
                                    </Show>
                                  </span>
                                  <Show when={!event.ok && !event.cancelled && event.error}><span class="am-cc-log-error">{event.error}</span></Show>
                                </td>
                                <td class="am-cc-num" title={event.ttftMs ? `First token after ${formatLatency(event.ttftMs)}` : undefined}>{formatLatency(event.latencyMs)}</td>
                                <td class="am-cc-num">
                                  {event.estimated ? "≈ " : ""}
                                  {formatCount(event.tokensIn)} → {formatCount(event.tokensOut)}
                                  <Show when={cachedNote(event.cachedTokensIn, event.tokensIn)}>
                                    {(note) => (
                                      <span
                                        class="am-cc-muted"
                                        title="Prompt tokens the provider read from its prompt cache"
                                      >
                                        {" "}
                                        · {note()}
                                      </span>
                                    )}
                                  </Show>
                                  {/* kilocode_change start (CannonBolt GW-026) */}
                                  <Show when={(event.costUsd ?? 0) > 0}>
                                    <span class="am-cc-muted" title="What this answer cost, estimated"> · {formatUsd(event.costUsd ?? 0)}</span>
                                  </Show>
                                  {/* kilocode_change end */}
                                </td>
                              </tr>
                            )}
                          </For>
                        </tbody>
                      </table>
                    </div>
                  </Show>
                </section>
              </div>
            )}
          </Show>
        </Show>
      </div>
      <Show when={confirmReset()}>
        <ConfirmDialog
          title="Reset usage statistics?"
          body="Request counts, token totals and the request log start over from now. Provider quotas, accounts and combos are kept."
          confirm="Reset statistics"
          danger
          busy={resetting()}
          onConfirm={reset}
          onCancel={() => setConfirmReset(false)}
        />
      </Show>
    </div>
  )
}

function Kpi(props: { label: string; value: string; detail: string; tone?: Tone }) {
  return (
    <div class="am-cc-kpi">
      <span class="am-cc-kpi-label">{props.label}</span>
      <strong class="am-cc-kpi-value" classList={props.tone ? toneClasses(props.tone) : {}}>{props.value}</strong>
      <span class="am-cc-kpi-detail">{props.detail}</span>
    </div>
  )
}

/** Stacked bars over the range; labels stay HTML so they never stretch with the plot. */
function UsageChart(props: { series: UsagePoint[]; metric: ChartMetric }) {
  const HEIGHT = 140
  const SLOT = 10
  const parts = (point: UsagePoint): [number, number] =>
    // kilocode_change start (CannonBolt GW-026): spend, whose days are often far below one dollar
    props.metric === "requests"
      ? [Math.max(0, point.requests - point.failures), point.failures]
      : props.metric === "spend"
        ? [point.costUsd ?? 0, 0]
        : [point.tokensIn, point.tokensOut]
  const peak = createMemo(() => Math.max(props.metric === "spend" ? 0.01 : 1, ...props.series.map((point) => parts(point)[0] + parts(point)[1])))
  const labels = createMemo(() => {
    const count = props.series.length
    if (!count) return []
    const step = Math.max(1, Math.ceil(count / 6))
    return props.series.filter((_, index) => index % step === 0 || index === count - 1).map((point) => pointLabel(point.at))
  })
  const describe = (point: UsagePoint) =>
    props.metric === "requests"
      ? `${pointLabel(point.at)}: ${formatCount(point.requests)} requests${point.failures ? `, ${formatCount(point.failures)} failed` : ""}`
      : props.metric === "spend"
        ? `${pointLabel(point.at)}: ${formatUsd(point.costUsd ?? 0)}`
        : `${pointLabel(point.at)}: ${formatCount(point.tokensIn)} tokens in, ${formatCount(point.tokensOut)} out`
  // kilocode_change end
  return (
    <div class="am-cc-chart">
      <div class="am-cc-chart-plot">
        <span class="am-cc-chart-peak">{props.metric === "spend" ? formatUsd(peak()) : formatCount(peak())}</span>
        <svg viewBox={`0 0 ${Math.max(1, props.series.length) * SLOT} ${HEIGHT}`} preserveAspectRatio="none" role="img" aria-label={props.metric === "requests" ? "Requests over time" : props.metric === "spend" ? "Spend over time" : "Tokens over time"}>
          <line class="am-cc-chart-grid" x1="0" x2={props.series.length * SLOT} y1={HEIGHT / 2} y2={HEIGHT / 2} />
          <For each={props.series}>
            {(point, index) => {
              const lower = () => (parts(point)[0] / peak()) * (HEIGHT - 4)
              const upper = () => (parts(point)[1] / peak()) * (HEIGHT - 4)
              return (
                <g class="am-cc-bar">
                  <title>{describe(point)}</title>
                  <rect class="am-cc-bar-hit" x={index() * SLOT} y="0" width={SLOT} height={HEIGHT} />
                  <rect
                    classList={{ "am-cc-bar-ok": props.metric === "requests", "am-cc-bar-in": props.metric !== "requests" }}
                    x={index() * SLOT + 1.5}
                    y={HEIGHT - lower()}
                    width={SLOT - 3}
                    height={lower()}
                    rx="1.2"
                  />
                  <rect
                    classList={{ "am-cc-bar-fail": props.metric === "requests", "am-cc-bar-out": props.metric === "tokens" }}
                    x={index() * SLOT + 1.5}
                    y={HEIGHT - lower() - upper()}
                    width={SLOT - 3}
                    height={upper()}
                    rx="1.2"
                  />
                </g>
              )
            }}
          </For>
        </svg>
      </div>
      <div class="am-cc-chart-axis">
        <For each={labels()}>{(label) => <span>{label}</span>}</For>
      </div>
    </div>
  )
}

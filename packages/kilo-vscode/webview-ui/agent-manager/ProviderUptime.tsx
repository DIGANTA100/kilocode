/** @jsxImportSource solid-js */
// kilocode_change - new file (CannonBolt GW-035): each provider's last 24 hours, on its card and its page
import { For, Show, createSignal, onCleanup, onMount, type Component } from "solid-js"
import type { useVSCode } from "../src/context/vscode"
import { formatLatency, formatPercent, rateTone, type Tone } from "./control-center/format"
import { createGatewayClient } from "./control-center/gateway-client"
import { ToneDot } from "./control-center/parts"
import type { ProviderBreaker } from "./provider-health"
import {
  P50_NOTE,
  P95_NOTE,
  answeredNote,
  hourLabel,
  uptimeLine,
  uptimeState,
  type ProviderUptime,
  type UptimeReport,
} from "./provider-uptime"

const REFRESH_MS = 30_000
const TONES: Record<Tone, string> = {
  good: "am-cc-tone-good",
  warn: "am-cc-tone-warn",
  bad: "am-cc-tone-bad",
  muted: "am-cc-tone-muted",
}
const toneClass = (tone: Tone) => TONES[tone]

/**
 * Asks Gateway-Lite how the providers did, now and every 30 seconds while the page is visible. A failed
 * request keeps the last answer; the provider list itself says when Gateway-Lite can't be reached.
 */
export function createProviderUptime(vscode: ReturnType<typeof useVSCode>) {
  const client = createGatewayClient(
    {
      postMessage: (message) => vscode.postMessage(message),
      onMessage: (handler) =>
        vscode.onMessage((message) => handler(message as { type: string; [key: string]: unknown })),
    },
    "health",
  )
  const [report, setReport] = createSignal<UptimeReport>()
  // Breakers newer than the provider list's, until the next list.
  const [newer, setNewer] = createSignal<UptimeReport["providers"]>({})
  const load = async () => {
    const next = await client.request<UptimeReport>("usage.health").catch(() => undefined)
    if (!next?.providers) return
    setReport(next)
    setNewer(next.providers)
  }
  /** A new provider list came: its breakers count until the next answer, also if there is none. */
  const relist = () => {
    setNewer({})
    void load()
  }
  onMount(() => void load())
  const timer = setInterval(() => {
    if (document.visibilityState === "visible") void load()
  }, REFRESH_MS)
  onCleanup(() => {
    clearInterval(timer)
    client.dispose()
  })
  /** The provider's breaker as last heard, so everything on the page says the same. */
  const breakerOf = (provider: { id: string; breaker?: ProviderBreaker }) =>
    newer()[provider.id]?.breaker ?? provider.breaker
  return { report, relist, breakerOf }
}

interface UptimeProps {
  report: UptimeReport | undefined
  uptime: ProviderUptime | undefined
  breaker: ProviderBreaker | undefined
}

/** The line on a provider's card. */
export const UptimeLine: Component<UptimeProps & { usable: boolean }> = (props) => {
  const line = () => (props.report?.recording ? uptimeLine(props.uptime, props.breaker, props.usable) : undefined)
  return (
    <Show when={line()}>
      {(value) => (
        <div class="am-providers-uptime" title={value().title}>
          <ToneDot tone={value().tone} />
          <span>{value().text}</span>
        </div>
      )}
    </Show>
  )
}

/** The section on a provider's page: rate, times, breaker and the 24 hours. */
export const UptimeCard: Component<UptimeProps> = (props) => {
  const state = () => uptimeState(props.breaker)
  const summary = () => {
    if (!props.report?.recording) return "Usage recording is off, so Gateway-Lite counts nothing here."
    return props.uptime?.attempts ? answeredNote(props.uptime) : "No request went to this provider yet."
  }
  return (
    <Show when={props.report}>
      <section class="am-providers-card am-providers-uptime-card">
        <div class="am-providers-section-heading">
          <div>
            <h3>Last 24 hours</h3>
            <p>{summary()}</p>
          </div>
        </div>
        <Show when={props.uptime?.attempts ? props.uptime : undefined}>
          {(uptime) => (
            <>
              <dl>
                <div title={answeredNote(uptime())}>
                  <dt>Answered</dt>
                  <dd class={toneClass(rateTone(uptime().successRate, uptime().attempts))}>
                    {formatPercent(uptime().successRate)}
                  </dd>
                </div>
                <div title={P50_NOTE}>
                  <dt>Typical time (p50)</dt>
                  <dd>{formatLatency(uptime().p50LatencyMs)}</dd>
                </div>
                <div title={P95_NOTE}>
                  <dt>Slow answers (p95)</dt>
                  <dd>{formatLatency(uptime().p95LatencyMs)}</dd>
                </div>
                <div title={state().detail}>
                  <dt>State</dt>
                  <dd class={toneClass(state().tone)}>{state().text}</dd>
                </div>
              </dl>
              <div class="am-providers-uptime-strip" role="img" aria-label={answeredNote(uptime())}>
                <For each={uptime().hours}>
                  {(hour) => {
                    const label = hourLabel(hour)
                    return <i class={toneClass(label.tone)} title={label.title} />
                  }}
                </For>
              </div>
              <div class="am-providers-uptime-ends" aria-hidden="true">
                <span>24 h ago</span>
                <span>Now</span>
              </div>
            </>
          )}
        </Show>
      </section>
    </Show>
  )
}

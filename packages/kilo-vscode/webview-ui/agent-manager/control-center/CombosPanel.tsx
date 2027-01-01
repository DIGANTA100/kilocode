/** @jsxImportSource solid-js */
/** Combos: chains of provider models that agents select as one model. */
import { For, Show, createEffect, createMemo, createSignal, on, onCleanup, onMount, type Component } from "solid-js"
import { Icon } from "@kilocode/kilo-ui/icon"
import { useSession } from "../../src/context/session"
import { useVSCode } from "../../src/context/vscode"
import { ComboEditor } from "./ComboEditor"
import { EmptyArt } from "./empty-art"
import { registerAgentModel } from "./agent-model"
import {
  comboTemplates,
  draftFromCombo,
  draftFromTemplate,
  duplicateCombo,
  emptyDraft,
  emptyStep,
  exportCombos,
  parseComboImport,
  stepModelChoices,
  stepShares,
  uniqueId,
  usableProviders,
  type ComboDraft,
  type ComboTemplate,
} from "./combo-draft"
import { comboModelId, formatCount, formatLatency, formatPercent, formatRelative, rateTone, strategyLabel } from "./format"
import type { GatewayClient } from "./gateway-client"
import { StrictCard } from "./StrictCard" // kilocode_change - CannonBolt IQ-018
import { ConfirmDialog, EmptyState, NoticeBar, PanelHeader, RangeTabs, Skeleton, Toggle, ToneDot, copyText, createNotice } from "./parts"
import type { Combo, ComboStats, ComboTestResult, GatewayProvider, UsageRange } from "./types"

type TestState = { running: boolean; result?: ComboTestResult; error?: string }

const messageOf = (error: unknown) => (error instanceof Error ? error.message : String(error))
const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? "" : "s"}`

export const CombosPanel: Component<{
  client: GatewayClient
  providers: GatewayProvider[]
  reloadProviders: () => Promise<void>
  onCombos: (combos: Combo[]) => void
  openProviders: () => void
}> = (props) => {
  const session = useSession()
  const vscode = useVSCode()
  const agentHost = {
    postMessage: (message: Parameters<Parameters<typeof registerAgentModel>[0]["postMessage"]>[0]) => vscode.postMessage(message),
    onMessage: (handler: (message: { type: string; [key: string]: unknown }) => void) =>
      vscode.onMessage((message) => handler(message as { type: string; [key: string]: unknown })),
  }
  const [combos, setCombos] = createSignal<Combo[]>([])
  const [loaded, setLoaded] = createSignal(false)
  const [loadError, setLoadError] = createSignal("")
  const [stats, setStats] = createSignal<Record<string, ComboStats>>({})
  const [range, setRange] = createSignal<UsageRange>("7d")
  const [editing, setEditing] = createSignal<{ draft: ComboDraft; isNew: boolean }>()
  const [tests, setTests] = createSignal<Record<string, TestState>>({})
  const [removing, setRemoving] = createSignal<Combo>()
  const [importing, setImporting] = createSignal(false)
  const [pending, setPending] = createSignal<Record<string, boolean>>({})
  const [notice, showNotice] = createNotice()
  const [strict, setStrict] = createSignal(false) // kilocode_change - CannonBolt IQ-018
  let disposed = false
  onCleanup(() => (disposed = true))

  const publish = (list: Combo[]) => {
    setCombos(list)
    props.onCombos(list)
  }
  // kilocode_change - CannonBolt: "Try again" also starts a Gateway-Lite that failed to start (core src/gateway.js)
  const load = async (retry = false) => {
    try {
      publish(await props.client.request<Combo[]>("combos.list", retry ? { payload: { retry } } : {}))
      setLoadError("")
    } catch (error) {
      setLoadError(messageOf(error))
    } finally {
      setLoaded(true)
    }
  }
  const loadStats = async () => {
    try {
      const list = await props.client.request<ComboStats[]>("combos.stats", { payload: { range: range() } })
      setStats(Object.fromEntries(list.map((item) => [item.id, item])))
    } catch {
      // Cards simply show no statistics; the list itself still works.
    }
  }
  onMount(() => {
    void load()
    void loadStats()
  })
  createEffect(on(range, () => void loadStats(), { defer: true }))

  const templates = createMemo(() => comboTemplates(props.providers))
  const takenIds = () => combos().map((combo) => combo.id)
  const providerName = (id: string) => props.providers.find((provider) => provider.id === id)?.friendlyName ?? id
  const withPending = async (key: string, task: () => Promise<void>) => {
    setPending((current) => ({ ...current, [key]: true }))
    try {
      await task()
    } finally {
      setPending(({ [key]: _done, ...rest }) => rest)
    }
  }

  const startNew = (template?: ComboTemplate) => {
    if (template) return setEditing({ draft: draftFromTemplate(template, takenIds()), isNew: true })
    const draft = emptyDraft()
    const first = usableProviders(props.providers)[0]
    if (first) draft.steps = [emptyStep(first.id, stepModelChoices(first)[0]?.id ?? "")]
    setEditing({ draft, isNew: true })
  }

  const toggle = (combo: Combo, enabled: boolean) =>
    withPending(combo.id, async () => {
      publish(combos().map((item) => (item.id === combo.id ? { ...item, enabled } : item)))
      try {
        await props.client.request("combos.patch", { comboId: combo.id, payload: { enabled } })
        showNotice({ tone: "good", text: enabled ? `${combo.name} is on. Agents can select it.` : `${combo.name} is off. Agents no longer see it.` })
      } catch (error) {
        publish(combos().map((item) => (item.id === combo.id ? { ...item, enabled: combo.enabled } : item)))
        showNotice({ tone: "bad", text: messageOf(error) })
      }
    })

  const move = (combo: Combo, direction: -1 | 1) =>
    withPending("order", async () => {
      const ids = takenIds()
      const from = ids.indexOf(combo.id)
      const to = from + direction
      if (from < 0 || to < 0 || to >= ids.length) return
      ;[ids[from], ids[to]] = [ids[to]!, ids[from]!]
      try {
        publish(await props.client.request<Combo[]>("combos.reorder", { payload: { ids } }))
      } catch (error) {
        showNotice({ tone: "bad", text: messageOf(error) })
      }
    })

  const duplicate = (combo: Combo) =>
    withPending(combo.id, async () => {
      const copy = duplicateCombo(combo, takenIds())
      try {
        await props.client.request("combos.save", { payload: copy as unknown as Record<string, unknown> })
        await load()
        showNotice({ tone: "good", text: `Created ${copy.name}. It stays off until you switch it on.` })
      } catch (error) {
        showNotice({ tone: "bad", text: messageOf(error) })
      }
    })

  const remove = (combo: Combo) =>
    withPending(combo.id, async () => {
      try {
        await props.client.request("combos.remove", { comboId: combo.id })
        setRemoving(undefined)
        setTests(({ [combo.id]: _gone, ...rest }) => rest)
        await load()
        showNotice({ tone: "good", text: `Deleted ${combo.name}.` })
      } catch (error) {
        setRemoving(undefined)
        showNotice({ tone: "bad", text: messageOf(error) })
      }
    })

  const test = async (combo: Combo) => {
    setTests((current) => ({ ...current, [combo.id]: { running: true } }))
    try {
      const result = await props.client.request<ComboTestResult>("combos.test", { comboId: combo.id })
      if (disposed) return
      setTests((current) => ({ ...current, [combo.id]: { running: false, result } }))
      void loadStats()
    } catch (error) {
      setTests((current) => ({ ...current, [combo.id]: { running: false, error: messageOf(error) } }))
    }
  }

  const use = (combo: Combo) =>
    withPending(`use:${combo.id}`, async () => {
      try {
        await registerAgentModel(agentHost, { gatewayProviderID: "cannonbolt", modelID: comboModelId(combo.id), name: combo.name })
        session.selectModel("cannonbolt", comboModelId(combo.id))
        showNotice({ tone: "good", text: `The current session now uses ${combo.name}.` })
      } catch (error) {
        showNotice({ tone: "bad", text: messageOf(error) })
      }
    })

  const copyId = async (combo: Combo) => {
    const copied = await copyText(comboModelId(combo.id))
    showNotice(copied ? { tone: "good", text: `Copied ${comboModelId(combo.id)}.` } : { tone: "bad", text: "The model ID could not be copied." })
  }

  const exportAll = async () => {
    const copied = await copyText(exportCombos(combos()))
    showNotice(
      copied
        ? { tone: "good", text: `Copied ${plural(combos().length, "combo")} as JSON. Paste it into Import on another machine.` }
        : { tone: "bad", text: "The export could not be copied to the clipboard." },
    )
  }

  const importText = async (text: string) => {
    const parsed = parseComboImport(text)
    const taken = new Set(takenIds())
    const skipped = [...parsed.skipped]
    let saved = 0
    let renamed = 0
    for (const combo of parsed.combos) {
      const next = taken.has(combo.id) ? { ...combo, id: uniqueId(combo.id, taken) } : combo
      try {
        await props.client.request("combos.save", { payload: next as unknown as Record<string, unknown> })
        taken.add(next.id)
        saved++
        if (next !== combo) renamed++
      } catch (error) {
        skipped.push(`"${combo.name}": ${messageOf(error)}`)
      }
    }
    await load()
    void loadStats()
    setImporting(false)
    const parts = [
      saved ? `Imported ${plural(saved, "combo")}.` : "Nothing was imported.",
      renamed ? `${plural(renamed, "combo")} got a new ID because the old one was taken.` : "",
      skipped.length ? `Skipped ${skipped.join(" ")}` : "",
    ]
    showNotice({ tone: saved ? "good" : "bad", text: parts.filter(Boolean).join(" ") })
  }

  const saved = async (combo: Combo, andTest: boolean) => {
    setEditing(undefined)
    await load()
    void loadStats()
    showNotice({ tone: "good", text: `Saved ${combo.name}.` })
    if (andTest) void test(combo)
  }

  const list = () => (
    <>
      <PanelHeader
        title="Combos"
        summary="Chain models from different providers into one dependable model. Agents select a combo like any other model, and Gateway-Lite moves to the next step whenever one fails."
      >
        <RangeTabs value={range()} onChange={setRange} label="Statistics range" />
        <button type="button" class="am-cc-btn" onClick={() => setImporting(true)}>
          <Icon name="cloud-upload" size="small" />Import
        </button>
        <button type="button" class="am-cc-btn" disabled={!combos().length} onClick={exportAll}>
          <Icon name="download" size="small" />Export
        </button>
        <button type="button" class="am-cc-btn am-cc-btn-primary" onClick={() => startNew()}>
          <Icon name="plus" size="small" />New combo
        </button>
      </PanelHeader>
      <NoticeBar notice={notice()} onDismiss={() => showNotice(undefined)} />
      <div class="am-cc-scroll">
        {/* kilocode_change - CannonBolt IQ-018 */}
        <StrictCard client={props.client} onChange={setStrict} />
        <Show when={loaded()} fallback={<Skeleton rows={3} />}>
          <Show
            when={!loadError()}
            fallback={
              <EmptyState art="error" title="Combos could not be loaded" body={loadError()}>
                <button type="button" class="am-cc-btn" onClick={() => void load(true).then(loadStats)}>Try again</button>
              </EmptyState>
            }
          >
            <Show when={combos().length} fallback={<StartHere templates={templates()} providerName={providerName} onStart={startNew} openProviders={props.openProviders} />}>
              <div class="am-cc-combo-list">
                <For each={combos()}>
                  {(combo, index) => (
                    <ComboCard
                      combo={combo}
                      stats={stats()[combo.id]}
                      range={range()}
                      providerName={providerName}
                      first={index() === 0}
                      last={index() === combos().length - 1}
                      busy={pending()[combo.id] === true || pending().order === true}
                      using={pending()[`use:${combo.id}`] === true}
                      strict={strict()}
                      test={tests()[combo.id]}
                      onToggle={(enabled) => toggle(combo, enabled)}
                      onMove={(direction) => move(combo, direction)}
                      onEdit={() => setEditing({ draft: draftFromCombo(combo), isNew: false })}
                      onDuplicate={() => duplicate(combo)}
                      onRemove={() => setRemoving(combo)}
                      onTest={() => test(combo)}
                      onCloseTest={() => setTests(({ [combo.id]: _closed, ...rest }) => rest)}
                      onUse={() => use(combo)}
                      onCopyId={() => copyId(combo)}
                    />
                  )}
                </For>
              </div>
            </Show>
          </Show>
        </Show>
      </div>
    </>
  )

  return (
    <div class="am-cc-panel">
      <Show when={editing()} fallback={list()}>
        {(state) => (
          <ComboEditor
            client={props.client}
            providers={props.providers}
            draft={state().draft}
            isNew={state().isNew}
            takenIds={takenIds()}
            onCancel={() => setEditing(undefined)}
            onSaved={saved}
            openProviders={props.openProviders}
          />
        )}
      </Show>
      <Show when={removing()}>
        {(combo) => (
          <ConfirmDialog
            title={`Delete ${combo().name}?`}
            body={`Sessions that use ${comboModelId(combo().id)} will need another model. Its usage history stays in Usage.`}
            confirm="Delete combo"
            danger
            busy={pending()[combo().id] === true}
            onConfirm={() => remove(combo())}
            onCancel={() => setRemoving(undefined)}
          />
        )}
      </Show>
      <Show when={importing()}>
        <ImportDialog onImport={importText} onCancel={() => setImporting(false)} />
      </Show>
    </div>
  )
}

function StartHere(props: { templates: ComboTemplate[]; providerName: (id: string) => string; onStart: (template?: ComboTemplate) => void; openProviders: () => void }) {
  return (
    <div class="am-cc-start">
      <div class="am-cc-start-intro">
        <EmptyArt kind="combos" />
        <h3>Build your first combo</h3>
        <p>
          A combo is one model made of several. When a step fails, hits a rate limit or runs out of quota, the next step answers
          instead, and the agent carries on without noticing.
        </p>
      </div>
      <Show
        when={props.templates.length}
        fallback={
          <div class="am-cc-start-blocked">
            <p>Connect a provider and test at least one model to start from a template.</p>
            <button type="button" class="am-cc-btn am-cc-btn-primary" onClick={props.openProviders}>
              <Icon name="providers" size="small" />Open Providers
            </button>
          </div>
        }
      >
        <div class="am-cc-template-grid">
          <For each={props.templates}>
            {(template) => (
              <button type="button" class="am-cc-template" onClick={() => props.onStart(template)}>
                <span class="am-cc-template-head">
                  <strong>{template.name}</strong>
                  <span class="am-cc-chip am-cc-chip-gold">{strategyLabel(template.strategy)}</span>
                </span>
                <span class="am-cc-template-body">{template.summary}</span>
                <span class="am-cc-template-steps">
                  <For each={template.steps}>
                    {(step, index) => (
                      <>
                        <Show when={index() > 0}><Icon name="chevron-right" size="small" /></Show>
                        <span>{props.providerName(step.provider)}</span>
                      </>
                    )}
                  </For>
                </span>
              </button>
            )}
          </For>
        </div>
      </Show>
      <button type="button" class="am-cc-btn am-cc-btn-quiet" onClick={() => props.onStart()}>
        <Icon name="plus" size="small" />Start from scratch
      </button>
    </div>
  )
}

function ComboCard(props: {
  combo: Combo
  stats?: ComboStats
  range: UsageRange
  providerName: (id: string) => string
  first: boolean
  last: boolean
  busy: boolean
  using: boolean
  /** Strict mode is on: a combo can't be used until it is off (IQ-018). */
  strict: boolean
  test?: TestState
  onToggle: (enabled: boolean) => void
  onMove: (direction: -1 | 1) => void
  onEdit: () => void
  onDuplicate: () => void
  onRemove: () => void
  onTest: () => void
  onCloseTest: () => void
  onUse: () => void
  onCopyId: () => void
}) {
  const enabled = () => props.combo.enabled !== false
  const shares = createMemo(() =>
    props.combo.strategy === "weighted" ? stepShares(props.combo.steps.map((step) => ({ weight: typeof step.weight === "number" ? String(step.weight) : "" }))) : undefined,
  )
  const served = (index: number) => props.stats?.servedBy.find((item) => item.step === index)?.share
  const tested = (index: number) => props.test?.result?.steps.find((step) => step.index === index)
  const testing = () => props.test?.running === true
  return (
    <article class="am-cc-combo" classList={{ "am-cc-combo-off": !enabled() }}>
      <div class="am-cc-combo-head">
        <div class="am-cc-order">
          <button type="button" class="am-cc-icon-btn" aria-label={`Move ${props.combo.name} up`} title="Move up" disabled={props.first || props.busy} onClick={() => props.onMove(-1)}>
            <Icon name="chevron-down" size="small" class="am-cc-flip" />
          </button>
          <button type="button" class="am-cc-icon-btn" aria-label={`Move ${props.combo.name} down`} title="Move down" disabled={props.last || props.busy} onClick={() => props.onMove(1)}>
            <Icon name="chevron-down" size="small" />
          </button>
        </div>
        <div class="am-cc-combo-title">
          <div class="am-cc-combo-name">
            <h3>{props.combo.name}</h3>
            <span class="am-cc-chip am-cc-chip-gold">{strategyLabel(props.combo.strategy)}</span>
            <Show when={!enabled()}><span class="am-cc-chip">Off</span></Show>
          </div>
          <button type="button" class="am-cc-model-id" title="Copy the model ID agents use" onClick={props.onCopyId}>
            <code>{comboModelId(props.combo.id)}</code>
            <Icon name="copy" size="small" />
          </button>
          <Show when={props.combo.description}><p class="am-cc-combo-desc">{props.combo.description}</p></Show>
        </div>
        <Toggle checked={enabled()} label={enabled() ? `Turn ${props.combo.name} off` : `Turn ${props.combo.name} on`} disabled={props.busy} onChange={props.onToggle} />
      </div>

      <ol class="am-cc-route" aria-label="Steps, in order">
        <For each={props.combo.steps}>
          {(step, index) => (
            <li class="am-cc-hop" classList={{ "am-cc-hop-next": props.stats?.activeStep === index() && props.combo.strategy !== "priority" }}>
              <span class="am-cc-hop-index">{index() + 1}</span>
              <span class="am-cc-hop-text">
                <strong>{props.providerName(step.provider)}</strong>
                <code>{step.model ?? step.pattern}</code>
              </span>
              <Show when={shares()}>{(list) => <span class="am-cc-hop-tag" title="Share of first attempts">{formatPercent(list()[index()] ?? 0)}</span>}</Show>
              <Show when={tested(index())}>
                {(result) => (
                  <ToneDot
                    tone={result().result === "passed" ? "good" : result().result === "failed" ? "bad" : "muted"}
                    label={result().result === "passed" ? "Answered the test" : result().result === "failed" ? "Failed the test" : "Not tested"}
                  />
                )}
              </Show>
              <Show when={served(index()) !== undefined}>
                <span class="am-cc-hop-served" title={`Answered ${formatPercent(served(index()) ?? 0)} of this combo's requests`}>
                  <span style={{ width: `${Math.max(4, Math.round((served(index()) ?? 0) * 100))}%` }} />
                </span>
              </Show>
            </li>
          )}
        </For>
      </ol>

      <ComboStatsList stats={props.stats} />

      <div class="am-cc-combo-foot">
        <div class="am-cc-combo-actions">
          <button type="button" class="am-cc-btn am-cc-btn-quiet" disabled={testing()} onClick={props.onTest}>
            <Show when={testing()} fallback={<Icon name="play" size="small" />}><span class="am-cc-spinner" aria-hidden="true" /></Show>
            {testing() ? "Testing…" : "Test"}
          </button>
          <button type="button" class="am-cc-btn am-cc-btn-quiet" onClick={props.onEdit}>
            <Icon name="pencil-line" size="small" />Edit
          </button>
          <button type="button" class="am-cc-btn am-cc-btn-quiet" disabled={props.busy} onClick={props.onDuplicate}>
            <Icon name="copy" size="small" />Duplicate
          </button>
          <button type="button" class="am-cc-btn am-cc-btn-quiet am-cc-btn-danger-quiet" disabled={props.busy} onClick={props.onRemove}>
            <Icon name="trash" size="small" />Delete
          </button>
        </div>
        <button
          type="button"
          class="am-cc-btn"
          disabled={!enabled() || props.using || props.strict}
          title={
            props.strict
              ? "Turn strict mode off to use a combo"
              : enabled()
                ? "Select this combo for the current session"
                : "Turn the combo on to use it"
          }
          onClick={props.onUse}
        >
          <Icon name="arrow-right" size="small" />
          {props.using ? "Loading…" : "Use in Agent"}
        </button>
      </div>

      <Show when={props.test}>{(state) => <TestReport state={state()} providerName={props.providerName} onClose={props.onCloseTest} />}</Show>
    </article>
  )
}

/** A combo's numbers for the chosen range. */
function ComboStatsList(props: { stats?: ComboStats }) {
  const requests = () => props.stats?.requests ?? 0
  return (
    <dl class="am-cc-combo-stats">
      <div>
        <dt>Requests</dt>
        <dd>{formatCount(requests())}</dd>
      </div>
      <div>
        <dt>Success</dt>
        <dd
          classList={{
            "am-cc-tone-good": rateTone(props.stats?.successRate ?? 0, requests()) === "good",
            "am-cc-tone-warn": rateTone(props.stats?.successRate ?? 0, requests()) === "warn",
            "am-cc-tone-bad": rateTone(props.stats?.successRate ?? 0, requests()) === "bad",
          }}
        >
          {requests() ? formatPercent(props.stats?.successRate ?? 0) : "—"}
        </dd>
      </div>
      <div>
        <dt>Failed over</dt>
        <dd>{requests() ? formatPercent(props.stats?.failoverRate ?? 0) : "—"}</dd>
      </div>
      <div>
        <dt>Avg latency</dt>
        <dd>{formatLatency(props.stats?.avgLatencyMs)}</dd>
      </div>
      <div>
        <dt>Tokens</dt>
        <dd>{formatCount((props.stats?.tokensIn ?? 0) + (props.stats?.tokensOut ?? 0))}</dd>
      </div>
      <div>
        <dt>Last used</dt>
        <dd>{formatRelative(props.stats?.lastUsedAt)}</dd>
      </div>
    </dl>
  )
}

function TestReport(props: { state: TestState; providerName: (id: string) => string; onClose: () => void }) {
  const summary = () => {
    const steps = props.state.result?.steps ?? []
    const tried = steps.filter((step) => step.result !== "skipped").length
    const passed = steps.filter((step) => step.result === "passed").length
    if (!tried) return "No step could be tried"
    return passed === tried ? `All ${plural(tried, "step")} answered` : `${passed} of ${plural(tried, "step")} answered`
  }
  return (
    <div class="am-cc-test" aria-live="polite">
      <Show when={props.state.running}>
        <div class="am-cc-test-running">
          <span class="am-cc-spinner" aria-hidden="true" />
          Sending one short request through each step…
        </div>
      </Show>
      <Show when={props.state.error}>
        <div class="am-cc-test-head">
          <ToneDot tone="bad" />
          <strong>{props.state.error}</strong>
          <button type="button" class="am-cc-icon-btn" aria-label="Close test results" onClick={props.onClose}><Icon name="close-small" size="small" /></button>
        </div>
      </Show>
      <Show when={props.state.result}>
        {(result) => (
          <>
            <div class="am-cc-test-head">
              <ToneDot tone={result().ok ? "good" : "bad"} />
              <strong>{summary()}</strong>
              <span class="am-cc-test-note">{result().ok ? "The combo can serve requests." : "Requests through this combo will fail until a step works."}</span>
              <button type="button" class="am-cc-icon-btn" aria-label="Close test results" onClick={props.onClose}><Icon name="close-small" size="small" /></button>
            </div>
            <ul class="am-cc-test-steps">
              <For each={result().steps}>
                {(step) => (
                  <li>
                    <span
                      class="am-cc-test-badge"
                      classList={{ "am-cc-tone-good": step.result === "passed", "am-cc-tone-bad": step.result === "failed", "am-cc-tone-muted": step.result === "skipped" }}
                    >
                      {step.result === "passed" ? "Passed" : step.result === "failed" ? "Failed" : "Skipped"}
                    </span>
                    <span class="am-cc-test-step">
                      <strong>Step {step.index + 1}</strong> · {step.providerName || props.providerName(step.provider)}
                      <Show when={step.model}><code>{step.model}</code></Show>
                      <Show when={step.account}><small>{step.account}</small></Show>
                    </span>
                    <span class="am-cc-test-detail">
                      {step.result === "passed" ? `${formatLatency(step.latencyMs)}${step.reply ? ` · “${step.reply}”` : ""}` : step.reason ?? ""}
                    </span>
                  </li>
                )}
              </For>
            </ul>
          </>
        )}
      </Show>
    </div>
  )
}

function ImportDialog(props: { onImport: (text: string) => Promise<void>; onCancel: () => void }) {
  const [text, setText] = createSignal("")
  const [busy, setBusy] = createSignal(false)
  const [fileError, setFileError] = createSignal("")
  let file: HTMLInputElement | undefined
  let area: HTMLTextAreaElement | undefined
  const onKey = (event: KeyboardEvent) => {
    if (event.key !== "Escape") return
    event.preventDefault()
    event.stopPropagation()
    props.onCancel()
  }
  onMount(() => {
    window.addEventListener("keydown", onKey, true)
    area?.focus()
  })
  onCleanup(() => window.removeEventListener("keydown", onKey, true))
  const readFile = (input: HTMLInputElement) => {
    const chosen = input.files?.[0]
    if (!chosen) return
    if (chosen.size > 1_000_000) return setFileError("That file is too large to be a combos export.")
    setFileError("")
    void chosen.text().then(setText, () => setFileError("The file could not be read."))
  }
  const run = async () => {
    setBusy(true)
    try {
      await props.onImport(text())
    } finally {
      setBusy(false)
    }
  }
  return (
    <div class="am-cc-confirm-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) props.onCancel() }}>
      <div class="am-cc-confirm am-cc-import" role="dialog" aria-modal="true" aria-label="Import combos">
        <h3>Import combos</h3>
        <p>Paste an export from another CannonBolt install, or choose the file. Combos whose ID is taken are added under a new ID.</p>
        <textarea
          ref={area}
          class="am-cc-textarea"
          spellcheck={false}
          value={text()}
          placeholder='{ "kind": "cannonbolt.combos", "version": 1, "combos": [ … ] }'
          onInput={(event) => setText(event.currentTarget.value)}
        />
        <Show when={fileError()}><p class="am-cc-field-error">{fileError()}</p></Show>
        <input ref={file} type="file" accept=".json,application/json" class="am-cc-hidden" onChange={(event) => readFile(event.currentTarget)} />
        <div class="am-cc-confirm-actions">
          <button type="button" class="am-cc-btn am-cc-btn-quiet" onClick={() => file?.click()}>
            <Icon name="folder" size="small" />Choose file…
          </button>
          <span class="am-cc-grow" />
          <button type="button" class="am-cc-btn" onClick={props.onCancel}>Cancel</button>
          <button type="button" class="am-cc-btn am-cc-btn-primary" disabled={!text().trim() || busy()} onClick={run}>
            {busy() ? "Importing…" : "Import"}
          </button>
        </div>
      </div>
    </div>
  )
}

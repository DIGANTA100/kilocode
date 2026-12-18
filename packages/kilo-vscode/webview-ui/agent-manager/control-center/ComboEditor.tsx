/** @jsxImportSource solid-js */
/**
 * Creating and editing a combo. The right column previews the route against the live
 * accounts as the user edits, without sending a request.
 */
import { For, Match, Show, Switch, createEffect, createMemo, createSignal, onCleanup, onMount, type Component } from "solid-js"
import { createStore, produce, unwrap } from "solid-js/store"
import { Icon } from "@kilocode/kilo-ui/icon"
import {
  COMBO_ID_PATTERN,
  DESCRIPTION_LIMIT,
  comboFromDraft,
  draftProblems,
  emptyStep,
  slugify,
  stepModelChoices,
  stepShares,
  uniqueId,
  usableProviders,
  type ComboDraft,
  type DraftProblem,
  type StepDraft,
  type ToolNeed,
} from "./combo-draft"
import { formatPercent, readyAccountCount, stepLockNote, stepStatusLabel, stepTone, strategies } from "./format"
import type { GatewayClient } from "./gateway-client"
import { ConfirmDialog, PanelHeader, Toggle, ToneDot } from "./parts"
import type { Combo, ComboPreview, ComboStrategy, GatewayProvider, StepPreview } from "./types"

const messageOf = (error: unknown) => (error instanceof Error ? error.message : String(error))
type PreviewState = "incomplete" | "loading" | "ready" | "error"
const ORDER_LIMIT = 6

export const ComboEditor: Component<{
  client: GatewayClient
  providers: GatewayProvider[]
  draft: ComboDraft
  isNew: boolean
  takenIds: string[]
  onCancel: () => void
  onSaved: (combo: Combo, andTest: boolean) => void
  openProviders: () => void
}> = (props) => {
  const [draft, setDraft] = createStore<ComboDraft>(structuredClone(props.draft))
  const initial = JSON.stringify(comboFromDraft(props.draft))
  const [idTouched, setIdTouched] = createSignal(!props.isNew || props.draft.id !== "")
  const [showProblems, setShowProblems] = createSignal(false)
  const [saving, setSaving] = createSignal(false)
  const [saveError, setSaveError] = createSignal("")
  const [confirmLeave, setConfirmLeave] = createSignal(false)
  const [preview, setPreview] = createSignal<ComboPreview>()
  const [previewState, setPreviewState] = createSignal<PreviewState>("incomplete")
  const [previewError, setPreviewError] = createSignal("")

  const problems = createMemo(() => draftProblems(draft, props.providers, props.isNew ? props.takenIds : []))
  const problemsFor = (field: string) => (showProblems() ? problems().filter((problem) => problem.field === field) : [])
  const shares = createMemo(() => (draft.strategy === "weighted" ? stepShares(draft.steps) : undefined))
  const dirty = () => JSON.stringify(comboFromDraft(draft)) !== initial
  const providerName = (id: string) => props.providers.find((provider) => provider.id === id)?.friendlyName ?? id

  const setName = (name: string) => {
    setDraft("name", name)
    if (props.isNew && !idTouched()) setDraft("id", uniqueId(slugify(name), props.takenIds))
  }
  const updateStep = (index: number, patch: Partial<StepDraft>) => setDraft("steps", index, patch)
  const moveStep = (index: number, direction: -1 | 1) =>
    setDraft(
      produce((state) => {
        const to = index + direction
        if (to < 0 || to >= state.steps.length) return
        const [step] = state.steps.splice(index, 1)
        state.steps.splice(to, 0, step!)
      }),
    )
  const addStep = () => {
    const used = new Set(draft.steps.map((step) => step.provider))
    // A fallback is most useful on another provider, so suggest one not yet in the chain.
    const usable = usableProviders(props.providers)
    const next = usable.find((provider) => !used.has(provider.id)) ?? usable[0]
    // On a provider already in the chain, start from a model the chain does not use yet.
    const taken = new Set(draft.steps.filter((step) => step.provider === next?.id && step.mode === "model").map((step) => step.model))
    const choices = stepModelChoices(next)
    const model = choices.find((item) => !taken.has(item.id)) ?? choices[0]
    setDraft("steps", draft.steps.length, emptyStep(next?.id ?? "", model?.id ?? ""))
  }
  const removeStep = (index: number) => setDraft(produce((state) => void state.steps.splice(index, 1)))
  const setStrategy = (strategy: ComboStrategy) => setDraft("strategy", strategy)

  // Live preview: debounced, and only the newest answer counts.
  let previewTimer: ReturnType<typeof setTimeout> | undefined
  let previewTicket = 0
  createEffect(() => {
    const combo = comboFromDraft(draft)
    clearTimeout(previewTimer)
    const ticket = ++previewTicket
    const incomplete = combo.steps.some((step) => !step.provider || (!step.model && !step.pattern) || !props.providers.some((provider) => provider.id === step.provider))
    if (!combo.steps.length || incomplete) {
      setPreviewState("incomplete")
      return
    }
    setPreviewState("loading")
    const payload = { ...combo, id: COMBO_ID_PATTERN.test(combo.id) ? combo.id : "draft", name: combo.name || "Draft" }
    previewTimer = setTimeout(() => {
      props.client.request<ComboPreview>("combos.preview", { payload: { combo: payload } }).then(
        (result) => {
          if (ticket !== previewTicket) return
          setPreview(result)
          setPreviewState("ready")
        },
        (error) => {
          if (ticket !== previewTicket) return
          setPreviewError(messageOf(error))
          setPreviewState("error")
        },
      )
    }, 400)
  })
  onCleanup(() => {
    clearTimeout(previewTimer)
    previewTicket++
  })

  const leave = () => (dirty() ? setConfirmLeave(true) : props.onCancel())
  const onKey = (event: KeyboardEvent) => {
    if (confirmLeave()) return
    if (event.key === "Escape" && !(event.target as HTMLElement | null)?.closest("select")) {
      // First Escape leaves the editor; the Control Center closes on the next one.
      event.preventDefault()
      event.stopPropagation()
      leave()
    } else if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) {
      event.preventDefault()
      void save(false)
    }
  }
  onMount(() => window.addEventListener("keydown", onKey, true))
  onCleanup(() => window.removeEventListener("keydown", onKey, true))

  const save = async (andTest: boolean) => {
    setShowProblems(true)
    if (problems().length || saving()) return
    setSaving(true)
    setSaveError("")
    try {
      const combo = comboFromDraft(unwrap(draft))
      await props.client.request<Combo>("combos.save", { payload: combo as unknown as Record<string, unknown> })
      props.onSaved(combo, andTest)
    } catch (error) {
      setSaveError(messageOf(error))
    } finally {
      setSaving(false)
    }
  }

  const blocking = () => (showProblems() ? problems().length : 0)

  return (
    <>
      <PanelHeader
        title={props.isNew ? "New combo" : `Edit ${props.draft.name}`}
        summary={props.isNew ? "Name it, pick how the first step is chosen, then add the steps in fallback order." : "Changes apply to the next request through this combo."}
        back={leave}
      >
        <button type="button" class="am-cc-btn" onClick={leave}>Cancel</button>
        <button type="button" class="am-cc-btn" disabled={saving()} onClick={() => save(true)}>
          <Icon name="play" size="small" />Save and test
        </button>
        <button type="button" class="am-cc-btn am-cc-btn-primary" disabled={saving()} title="Save (Ctrl+Enter)" onClick={() => save(false)}>
          <Icon name="check" size="small" />
          {saving() ? "Saving…" : props.isNew ? "Create combo" : "Save changes"}
        </button>
      </PanelHeader>
      <Show when={saveError() || blocking()}>
        <div class="am-cc-notice am-cc-notice-bad" role="alert">
          <Icon name="warning" size="small" />
          <span>{saveError() || `Fix ${blocking() === 1 ? "the highlighted field" : `the ${blocking()} highlighted fields`} to save.`}</span>
        </div>
      </Show>
      <div class="am-cc-editor">
        <div class="am-cc-editor-form am-cc-scroll">
          <section class="am-cc-section">
            <h3 class="am-cc-section-title">Identity</h3>
            <div class="am-cc-field-grid">
              <label class="am-cc-field" classList={{ "am-cc-field-bad": problemsFor("name").length > 0 }}>
                <span>Name</span>
                <input value={draft.name} maxLength={80} placeholder="Fast and reliable" onInput={(event) => setName(event.currentTarget.value)} />
                <FieldErrors problems={problemsFor("name")} />
              </label>
              <label class="am-cc-field" classList={{ "am-cc-field-bad": problemsFor("id").length > 0 }}>
                <span>Model ID</span>
                <span class="am-cc-affix">
                  <span>cannonbolt/</span>
                  <input
                    class="am-cc-mono"
                    value={draft.id}
                    disabled={!props.isNew}
                    maxLength={64}
                    placeholder="fast-and-reliable"
                    onInput={(event) => {
                      setIdTouched(true)
                      setDraft("id", event.currentTarget.value.toLowerCase())
                    }}
                  />
                </span>
                <small>{props.isNew ? "Agents select the combo by this ID. It cannot change after you create it." : "The ID cannot change, so sessions that use this combo keep working."}</small>
                <FieldErrors problems={problemsFor("id")} />
              </label>
            </div>
            <label class="am-cc-field" classList={{ "am-cc-field-bad": problemsFor("description").length > 0 }}>
              <span>
                Description <em>{draft.description.length}/{DESCRIPTION_LIMIT}</em>
              </span>
              <textarea rows={2} value={draft.description} placeholder="What this combo is for" onInput={(event) => setDraft("description", event.currentTarget.value)} />
              <FieldErrors problems={problemsFor("description")} />
            </label>
            <div class="am-cc-inline">
              <Toggle checked={draft.enabled} label="Offer this combo to agents" onChange={(enabled) => setDraft("enabled", enabled)} />
              <span>{draft.enabled ? "Agents can select this combo." : "Off: kept, but not offered to agents."}</span>
            </div>
            <div class="am-cc-inline">
              <Toggle
                checked={draft.cache}
                label="Reuse answers to repeated requests"
                onChange={(cache) => setDraft("cache", cache)}
              />
              <span>
                {draft.cache
                  ? "A request this combo answered in the last few minutes gets the same answer again, without using quota. Retrying a bad answer returns it again until it expires."
                  : "Off: every request asks a provider."}
              </span>
            </div>
            <div class="am-cc-inline">
              <Toggle
                checked={draft.failoverOn403}
                label="Move on after a 403"
                onChange={(failoverOn403) => setDraft("failoverOn403", failoverOn403)}
              />
              <span classList={{ "am-cc-tone-warn": draft.failoverOn403 }}>
                {draft.failoverOn403
                  ? "A 403 rests the account for a while and the request moves on. A 403 usually means the provider banned or refused the key: it is not marked as needing you, and it is tried again after each rest."
                  : "Off: a 403 stops the request, and Providers marks the account as needing you. A 403 that names a limit moves on either way."}
              </span>
            </div>
          </section>

          <section class="am-cc-section">
            <h3 class="am-cc-section-title">Strategy</h3>
            <p class="am-cc-section-hint">How Gateway-Lite chooses the first step. Whatever the strategy, a step that fails hands the request to the next one.</p>
            <div class="am-cc-strategy-grid" role="radiogroup" aria-label="Strategy">
              <For each={strategies}>
                {(strategy) => (
                  <button
                    type="button"
                    role="radio"
                    aria-checked={draft.strategy === strategy.id}
                    classList={{ "am-cc-strategy": true, "am-cc-strategy-on": draft.strategy === strategy.id }}
                    onClick={() => setStrategy(strategy.id)}
                  >
                    <strong>{strategy.label}</strong>
                    <span>{strategy.summary}</span>
                  </button>
                )}
              </For>
            </div>
          </section>

          <section class="am-cc-section">
            <div class="am-cc-section-row">
              <h3 class="am-cc-section-title">Steps</h3>
              <span class="am-cc-section-hint">{draft.strategy === "priority" ? "Tried top to bottom." : "Fallback order after the first step."}</span>
            </div>
            <Show when={usableProviders(props.providers).length === 0}>
              <div class="am-cc-notice">
                <Icon name="providers" size="small" />
                <span>No provider has a connected account yet.</span>
                <button type="button" class="am-cc-btn am-cc-btn-quiet" onClick={props.openProviders}>Open Providers</button>
              </div>
            </Show>
            <div class="am-cc-steps">
              <For each={draft.steps}>
                {(step, index) => (
                  <StepEditor
                    step={step}
                    index={index()}
                    count={draft.steps.length}
                    strategy={draft.strategy}
                    share={shares()?.[index()]}
                    providers={props.providers}
                    problems={problemsFor(`step:${index()}`)}
                    preview={preview()?.steps.find((item) => item.index === index())}
                    onChange={(patch) => updateStep(index(), patch)}
                    onMove={(direction) => moveStep(index(), direction)}
                    onRemove={() => removeStep(index())}
                  />
                )}
              </For>
            </div>
            <FieldErrors problems={problemsFor("steps")} />
            <button type="button" class="am-cc-add-step" onClick={addStep}>
              <Icon name="plus" size="small" />
              {draft.steps.length ? "Add a fallback step" : "Add a step"}
            </button>
          </section>
        </div>

        <aside class="am-cc-editor-side am-cc-scroll" aria-label="Route preview">
          <div class="am-cc-preview">
            <div class="am-cc-preview-head">
              <h3>Live route</h3>
              <span
                class="am-cc-preview-state"
                classList={{ "am-cc-tone-good": previewState() === "ready", "am-cc-tone-bad": previewState() === "error" }}
              >
                <Show when={previewState() === "loading"}><span class="am-cc-spinner" aria-hidden="true" /></Show>
                {previewState() === "loading" ? "Checking" : previewState() === "ready" ? "Up to date" : previewState() === "error" ? "Not available" : "Waiting for steps"}
              </span>
            </div>
            <p class="am-cc-section-hint">What the next request would try, checked against your accounts right now. Nothing is sent to a provider.</p>
            <Switch>
              <Match when={previewState() === "incomplete"}>
                <p class="am-cc-preview-empty">Choose a provider and a model or pattern for every step to see the route.</p>
              </Match>
              <Match when={previewState() === "error"}>
                <p class="am-cc-preview-error">{previewError()}</p>
              </Match>
              <Match when={preview()}>
                {(result) => (
                  <>
                    <ol class="am-cc-preview-steps">
                      <For each={result().steps}>
                        {(step) => (
                          <li>
                            <ToneDot tone={stepTone(step.status)} label={stepStatusLabel(step.status)} />
                            <div class="am-cc-preview-step">
                              <strong>
                                Step {step.index + 1} · {step.providerName}
                              </strong>
                              <code>{step.model ?? "No model yet"}</code>
                              <span>
                                {stepStatusLabel(step.status)}
                                <Show when={step.accounts.length && step.status === "ready"}>
                                  {" · "}
                                  {readyAccountCount(step)} of {step.accounts.length} accounts ready
                                </Show>
                              </span>
                              <Show when={step.reason}><span class="am-cc-preview-reason">{step.reason}</span></Show>
                              <Show when={step.status === "ready" && stepLockNote(step)}>
                                {(note) => <span class="am-cc-preview-reason">{note()}</span>}
                              </Show>
                            </div>
                            <Show when={step.share !== undefined}><span class="am-cc-hop-tag">{formatPercent(step.share ?? 0)}</span></Show>
                          </li>
                        )}
                      </For>
                    </ol>
                    <div class="am-cc-preview-order">
                      <h4>Next request tries</h4>
                      <Show when={result().order.length} fallback={<p class="am-cc-preview-error">No step can serve a request right now.</p>}>
                        <ol class="am-cc-order-list">
                          <For each={result().order.slice(0, ORDER_LIMIT)}>
                            {(route, index) => (
                              <li>
                                <span class="am-cc-order-n">{index() + 1}</span>
                                <span class="am-cc-order-text">
                                  <span>
                                    {providerName(route.provider)}
                                    <Show when={route.account}><small>{route.account}</small></Show>
                                  </span>
                                  <code>{route.model}</code>
                                </span>
                              </li>
                            )}
                          </For>
                        </ol>
                        <Show when={result().order.length > ORDER_LIMIT}>
                          <p class="am-cc-section-hint">…and {result().order.length - ORDER_LIMIT} more attempts if those fail.</p>
                        </Show>
                      </Show>
                      <Show when={result().varies}>
                        <p class="am-cc-section-hint">With this strategy the first step changes from request to request; this is one likely order.</p>
                      </Show>
                    </div>
                  </>
                )}
              </Match>
            </Switch>
          </div>
        </aside>
      </div>
      <Show when={confirmLeave()}>
        <ConfirmDialog
          title="Discard your changes?"
          body="The combo stays as it was before you started editing."
          confirm="Discard changes"
          danger
          onConfirm={props.onCancel}
          onCancel={() => setConfirmLeave(false)}
        />
      </Show>
    </>
  )
}

function FieldErrors(props: { problems: DraftProblem[] }) {
  return (
    <Show when={props.problems.length}>
      <ul class="am-cc-field-errors">
        <For each={props.problems}>{(problem) => <li>{problem.message}</li>}</For>
      </ul>
    </Show>
  )
}

const toolOptions: Array<{ value: ToolNeed; label: string }> = [
  { value: "", label: "Not required" },
  { value: "any", label: "Required" },
  { value: "B", label: "Reliable (grade B or better)" },
  { value: "A", label: "Most reliable (grade A)" },
]

function StepEditor(props: {
  step: StepDraft
  index: number
  count: number
  strategy: ComboStrategy
  share?: number
  providers: GatewayProvider[]
  problems: DraftProblem[]
  preview?: StepPreview
  onChange: (patch: Partial<StepDraft>) => void
  onMove: (direction: -1 | 1) => void
  onRemove: () => void
}) {
  const provider = () => props.providers.find((item) => item.id === props.step.provider)
  const choices = () => stepModelChoices(provider())
  const options = () => {
    const usable = usableProviders(props.providers)
    const current = provider()
    return current && !usable.includes(current) ? [...usable, current] : usable
  }
  const usableIds = () => new Set(usableProviders(props.providers).map((item) => item.id))
  const accounts = () => provider()?.accounts ?? []
  const pinned = (id: string) => props.step.accountIds.includes(id)
  const toggleAccount = (id: string) =>
    props.onChange({ accountIds: pinned(id) ? props.step.accountIds.filter((item) => item !== id) : [...props.step.accountIds, id] })
  const advanced = () => props.step.accountIds.length > 0 || props.step.tools !== "" || props.step.vision || props.step.contextK.trim() !== ""
  const advancedSummary = () => {
    const parts = [
      props.step.accountIds.length ? `${props.step.accountIds.length} pinned account${props.step.accountIds.length === 1 ? "" : "s"}` : "Any account",
      props.step.tools ? "tool calls" : "",
      props.step.vision ? "images" : "",
      props.step.contextK.trim() ? `${props.step.contextK.trim()}K context` : "",
    ]
    return parts.filter(Boolean).join(" · ")
  }
  const modelMissing = () => props.step.mode === "model" && props.step.model !== "" && !choices().some((model) => model.id === props.step.model)

  return (
    <div class="am-cc-step" classList={{ "am-cc-step-bad": props.problems.length > 0 }}>
      <div class="am-cc-step-rail">
        <span class="am-cc-step-index">{props.index + 1}</span>
        <button type="button" class="am-cc-icon-btn" aria-label={`Move step ${props.index + 1} up`} disabled={props.index === 0} onClick={() => props.onMove(-1)}>
          <Icon name="chevron-down" size="small" class="am-cc-flip" />
        </button>
        <button type="button" class="am-cc-icon-btn" aria-label={`Move step ${props.index + 1} down`} disabled={props.index === props.count - 1} onClick={() => props.onMove(1)}>
          <Icon name="chevron-down" size="small" />
        </button>
      </div>
      <div class="am-cc-step-body">
        <div class="am-cc-step-row">
          <label class="am-cc-field am-cc-field-provider">
            <span>Provider</span>
            <select
              value={props.step.provider}
              onChange={(event) => {
                const next = props.providers.find((item) => item.id === event.currentTarget.value)
                props.onChange({ provider: event.currentTarget.value, model: stepModelChoices(next)[0]?.id ?? "", accountIds: [] })
              }}
            >
              <option value="" disabled>Choose a provider</option>
              <For each={options()}>
                {(item) => (
                  <option value={item.id} selected={item.id === props.step.provider}>
                    {item.friendlyName}
                    {usableIds().has(item.id) ? "" : " (no connected account)"}
                  </option>
                )}
              </For>
            </select>
          </label>
          <div class="am-cc-field am-cc-field-mode">
            <span>Route by</span>
            <div class="am-cc-segment" role="radiogroup" aria-label="Route by">
              <button type="button" role="radio" aria-checked={props.step.mode === "model"} classList={{ "am-cc-segment-on": props.step.mode === "model" }} onClick={() => props.onChange({ mode: "model" })}>
                Model
              </button>
              <button
                type="button"
                role="radio"
                aria-checked={props.step.mode === "pattern"}
                classList={{ "am-cc-segment-on": props.step.mode === "pattern" }}
                onClick={() => props.onChange({ mode: "pattern", pattern: props.step.pattern || "*" })}
              >
                Pattern
              </button>
            </div>
          </div>
          <Show
            when={props.step.mode === "model"}
            fallback={
              <label class="am-cc-field am-cc-field-grow">
                <span>Pattern</span>
                <input class="am-cc-mono" value={props.step.pattern} placeholder="gpt-4*  ·  claude-*  ·  *" onInput={(event) => props.onChange({ pattern: event.currentTarget.value })} />
              </label>
            }
          >
            <label class="am-cc-field am-cc-field-grow">
              <span>Model</span>
              <select value={props.step.model} disabled={!provider()} onChange={(event) => props.onChange({ model: event.currentTarget.value })}>
                <option value="" disabled>{provider() ? "Choose a model" : "Choose a provider first"}</option>
                <Show when={modelMissing()}><option value={props.step.model} selected>{props.step.model} (no longer offered)</option></Show>
                <For each={choices()}>
                  {(model) => (
                    <option value={model.id} selected={model.id === props.step.model}>
                      {model.name ?? model.id}
                      {model.verified ? "  ✓ tested" : ""}
                    </option>
                  )}
                </For>
              </select>
            </label>
          </Show>
          <Show when={props.strategy === "weighted"}>
            <label class="am-cc-field am-cc-field-weight">
              <span>Weight</span>
              <input type="number" min="0" max="100" step="1" value={props.step.weight} placeholder="Equal" onInput={(event) => props.onChange({ weight: event.currentTarget.value })} />
              <small>{props.share !== undefined ? (props.share > 0 ? `${formatPercent(props.share)} first` : "Fallback only") : ""}</small>
            </label>
          </Show>
        </div>

        <details class="am-cc-step-more" open={advanced()}>
          <summary>
            <Icon name="sliders" size="small" />
            <span>Accounts and requirements</span>
            <small>{advancedSummary()}</small>
          </summary>
          <div class="am-cc-step-advanced">
            <div class="am-cc-field">
              <span>Accounts</span>
              <div class="am-cc-chips">
                <button type="button" classList={{ "am-cc-chip-toggle": true, "am-cc-chip-on": props.step.accountIds.length === 0 }} onClick={() => props.onChange({ accountIds: [] })}>
                  All accounts
                </button>
                <For each={accounts()}>
                  {(account) => (
                    <button
                      type="button"
                      classList={{ "am-cc-chip-toggle": true, "am-cc-chip-on": pinned(account.id) }}
                      disabled={!pinned(account.id) && (!account.enabled || !account.hasKey)}
                      title={!account.enabled ? "This account is switched off" : !account.hasKey ? "This account has no credential" : undefined}
                      onClick={() => toggleAccount(account.id)}
                    >
                      {account.label}
                    </button>
                  )}
                </For>
              </div>
              <small>Pin accounts to keep this step on them; otherwise any connected account may answer.</small>
            </div>
            <div class="am-cc-field-grid am-cc-field-grid-3">
              <label class="am-cc-field">
                <span>Tool calls</span>
                <select value={props.step.tools} onChange={(event) => props.onChange({ tools: event.currentTarget.value as ToolNeed })}>
                  <For each={toolOptions}>{(option) => <option value={option.value} selected={option.value === props.step.tools}>{option.label}</option>}</For>
                </select>
              </label>
              <label class="am-cc-field">
                <span>Minimum context</span>
                <span class="am-cc-affix am-cc-affix-end">
                  <input type="number" min="1" step="1" value={props.step.contextK} placeholder="Any" onInput={(event) => props.onChange({ contextK: event.currentTarget.value })} />
                  <span>K tokens</span>
                </span>
              </label>
              <label class="am-cc-check">
                <input type="checkbox" checked={props.step.vision} onChange={(event) => props.onChange({ vision: event.currentTarget.checked })} />
                <span>Needs image input</span>
              </label>
            </div>
          </div>
        </details>

        <FieldErrors problems={props.problems} />
        <Show when={!props.problems.length && props.preview && props.preview.status !== "ready" ? props.preview : undefined}>
          {(preview) => (
            <p class="am-cc-step-note">
              <ToneDot tone={stepTone(preview().status)} />
              {preview().reason ?? stepStatusLabel(preview().status)}
            </p>
          )}
        </Show>
      </div>
      <button type="button" class="am-cc-icon-btn am-cc-step-remove" aria-label={`Remove step ${props.index + 1}`} title="Remove step" disabled={props.count === 1} onClick={props.onRemove}>
        <Icon name="trash" size="small" />
      </button>
    </div>
  )
}

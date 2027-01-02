/**
 * Gateway-Lite model picker: combos, the provider models that were tested and added to Agent,
 * and tested models one choice adds, in one searchable list. Choosing one loads it into the
 * Agent's catalog first, so the session can use it straight away. While a Gateway-Lite model is
 * active it stands in for the native model selector.
 */
import { For, Show, createMemo, createSignal, onCleanup, onMount, type Component } from "solid-js"
import { Icon } from "@kilocode/kilo-ui/icon"
import { useSession } from "../../context/session"
import { useProvider } from "../../context/provider"
import { directModels } from "../../context/provider-utils"
import { useVSCode } from "../../context/vscode"
import {
  gatewayAddableModelOptions,
  gatewayAgentModelOptions,
  isGatewayAgentSelection,
} from "../../../../src/shared/provider-models"
import {
  gatewayPickerOptions,
  selectionLabel,
  type PickerAuto,
  type PickerCombo,
  type PickerOption,
} from "../../../../src/shared/gateway-picker"
import { rememberProviderNames } from "../../utils/answer-details" // kilocode_change (CannonBolt IQ-020)
import { KILO_AUTO } from "../../../../src/shared/provider-model"
import { STRICT_EVENT, controlCenterAvailable, openControlCenter } from "../../../agent-manager/control-center/open"

type ProviderModel = {
  id: string
  name?: string
  verified?: boolean
  agentEnabled?: boolean
  visible?: boolean
  chatEligible?: boolean
}
type ProviderEntry = {
  id: string
  friendlyName: string
  accounts: Array<{ id: string; enabled: boolean; hasKey: boolean }>
  models: ProviderModel[]
}

const friendly = (error: unknown) => {
  const text = String(error ?? "").replace(/^(?:\w*Error:\s*)+/, "")
  return /ECONNREFUSED|fetch failed|not running|timed? ?out/i.test(text) || !text
    ? "Gateway-Lite is not answering yet. It starts with CannonBolt; try again in a moment."
    : text
}

export const ProviderModelsSelector: Component<{ sessionID?: string; blocked?: boolean }> = (props) => {
  const session = useSession()
  const provider = useProvider()
  const vscode = useVSCode()
  const [providers, setProviders] = createSignal<ProviderEntry[]>([])
  const [combos, setCombos] = createSignal<PickerCombo[]>([])
  const [autos, setAutos] = createSignal<PickerAuto[]>([])
  // kilocode_change - CannonBolt IQ-018: only the exact model that was picked, so combos and Auto are not offered.
  const [strict, setStrict] = createSignal(false)
  const [loaded, setLoaded] = createSignal(false)
  const [loading, setLoading] = createSignal(false)
  const [loadError, setLoadError] = createSignal("")
  const [open, setOpen] = createSignal(false)
  const [query, setQuery] = createSignal("")
  const [activeIndex, setActiveIndex] = createSignal(0)
  const [registering, setRegistering] = createSignal("")
  const [registerError, setRegisterError] = createSignal("")
  const nonce = Math.random().toString(36).slice(2)
  const providersRequest = `agent-models-list-${nonce}`
  const combosRequest = `agent-combos-list-${nonce}`
  const autosRequest = `agent-auto-list-${nonce}`
  const strictRequest = `agent-strict-${nonce}`
  let selectionRequestId = ""
  let addRequestId = ""
  // Gateway-Lite starts with CannonBolt, so a first failure is often just early: ask again soon.
  let retry: ReturnType<typeof setTimeout> | undefined
  let attempts = 0
  let pendingSelection: PickerOption | undefined
  let root: HTMLDivElement | undefined
  let search: HTMLInputElement | undefined
  let list: HTMLDivElement | undefined

  const load = () => {
    setLoading(true)
    vscode.postMessage({ type: "gateway.request", id: providersRequest, action: "providers.list" })
    vscode.postMessage({ type: "gateway.request", id: combosRequest, action: "combos.list" })
    vscode.postMessage({ type: "gateway.request", id: autosRequest, action: "auto.list" })
    vscode.postMessage({ type: "gateway.request", id: strictRequest, action: "strict.get" })
  }
  const register = (item: PickerOption) => {
    selectionRequestId = `provider-model-register-${Math.random().toString(36).slice(2)}`
    vscode.postMessage({
      type: "registerProviderModel",
      requestId: selectionRequestId,
      providerID: "cannonbolt",
      gatewayProviderID: item.gatewayProviderID,
      modelID: item.modelID,
      name: item.name,
    })
  }
  const fail = (error: unknown) => {
    setRegistering("")
    setRegisterError(friendly(error))
    pendingSelection = undefined
  }
  // The combos and the auto models (GW-049) Gateway-Lite lists, by the request they answer.
  const receiveList = (id: string, data: unknown[]) => {
    if (id === combosRequest) setCombos(data as PickerCombo[])
    if (id === autosRequest) setAutos(data as PickerAuto[])
  }
  // A gateway without the switch answers with an error: it is not strict.
  const receiveStrict = (ok: boolean, data: unknown) =>
    setStrict(ok && (data as { strictModel?: unknown } | undefined)?.strictModel === true)
  const unsubscribe = vscode.onMessage((message) => {
    if (message.type === "providerModelRegistered" && message.requestId === selectionRequestId) {
      selectionRequestId = ""
      if (!message.ok || !pendingSelection) return fail(message.error ?? "The model could not be loaded into Agent.")
      session.selectModel("cannonbolt", pendingSelection.modelID, props.sessionID)
      setRegistering("")
      setRegisterError("")
      setOpen(false)
      pendingSelection = undefined
      return
    }
    if (message.type !== "gateway.result") return
    if (message.id === addRequestId) {
      addRequestId = ""
      if (!message.ok || !pendingSelection) return fail(message.error ?? "The model could not be added to Agent.")
      // Added: list it with the Agent models, then load it into the session like any of them.
      load()
      register(pendingSelection)
    } else if (message.id === providersRequest) {
      setLoading(false)
      setLoaded(true)
      if (message.ok && Array.isArray(message.data)) {
        setProviders(message.data as ProviderEntry[])
        rememberProviderNames(message.data as ProviderEntry[]) // kilocode_change (CannonBolt IQ-020)
        setLoadError("")
        attempts = 0
      } else if (!message.ok) {
        setLoadError(friendly(message.error))
        if (!retry && attempts < 8) {
          retry = setTimeout(
            () => {
              retry = undefined
              attempts += 1
              load()
            },
            Math.min(15_000, 2_000 * 2 ** attempts),
          )
        }
      }
    } else if (message.id === strictRequest) {
      receiveStrict(message.ok, message.data)
    } else if (message.ok && Array.isArray(message.data)) {
      receiveList(message.id, message.data)
    }
  })

  const selected = () => session.selected(props.sessionID)
  const active = () => isGatewayAgentSelection(selected())
  const listed = (text: string) =>
    gatewayPickerOptions(
      gatewayAgentModelOptions(providers()),
      strict() ? [] : combos(),
      text,
      gatewayAddableModelOptions(providers()),
      strict() ? [] : autos(),
      !strict(),
      directModels(provider.models(), provider.connected()),
    )
  const options = createMemo(() => listed(""))
  const visible = createMemo(() => listed(query()))
  // A model waiting under "Add to Agent" is not usable yet, so it never counts as the choice.
  const isDefault = () => selected()?.providerID === KILO_AUTO.providerID && selected()?.modelID === KILO_AUTO.modelID
  const isPicked = (item: PickerOption) => {
    // These two are the engine's own models: no Gateway-Lite registration stands between.
    if (item.kind === "default" || item.kind === "direct")
      return selected()?.providerID === item.gatewayProviderID && selected()?.modelID === item.modelID
    return item.kind !== "add" && isGatewayAgentSelection(selected(), item.modelID)
  }
  const chosen = () => options().find(isPicked)
  // The agent's own default is Gateway-Lite's automatic route, which strict mode refuses too.
  const automatic = () => (active() ? (selected()?.modelID.startsWith("cannonbolt/") ?? false) : isDefault())
  const mustPick = () => strict() && loaded() && !loadError() && automatic()
  const stale = () => mustPick() || (active() && loaded() && !loadError() && !chosen())
  const staleLabel = () => selectionLabel(selected()?.modelID ?? "", providers(), combos(), autos())
  const staleCombo = () => selected()?.modelID.startsWith("cannonbolt/") ?? false
  const triggerLabel = () => {
    const item = chosen()
    if (item) return item.kind === "model" || item.kind === "direct" ? `${item.group} · ${item.name}` : item.name
    if (mustPick()) return "Pick a model"
    // Active but not listed (a combo switched off, an account removed): say what the session holds.
    if (active()) return staleLabel()
    if (!provider.ready()) return "Loading models…"
    return provider.findModel(selected())?.name ?? "Choose a model"
  }
  const triggerTitle = () => {
    if (mustPick()) return "Strict mode is on. Pick one model before you send."
    if (stale()) return `${staleLabel()} is not available right now. Choose another combo or model.`
    return (
      chosen()?.detail ?? (strict() ? "Choose a tested provider model" : "Choose a combo or a tested provider model")
    )
  }
  const triggerIcon = () => {
    if (stale()) return "warning" as const
    if (chosen()?.kind === "auto" || chosen()?.kind === "default") return "star" as const
    return chosen()?.kind === "model" || (active() && !staleCombo()) ? ("providers" as const) : ("layers" as const)
  }

  const choose = (item: PickerOption) => {
    if (registering() || props.blocked) return
    if (item.kind === "default" || item.kind === "direct") {
      session.selectModel(item.gatewayProviderID, item.modelID, props.sessionID)
      setRegisterError("")
      return hide()
    }
    pendingSelection = item
    setRegisterError("")
    setRegistering(item.modelID)
    if (item.kind !== "add") return register(item)
    addRequestId = `agent-models-add-${Math.random().toString(36).slice(2)}`
    vscode.postMessage({
      type: "gateway.request",
      id: addRequestId,
      action: "models.patch",
      providerId: item.gatewayProviderID,
      payload: { modelId: item.providerModel, agentEnabled: true },
    })
  }

  const show = () => {
    if (props.blocked) return
    load()
    setQuery("")
    setRegisterError("")
    const current = visible().findIndex(isPicked)
    setActiveIndex(Math.max(0, current))
    setOpen(true)
    queueMicrotask(() => search?.focus())
  }
  const hide = () => setOpen(false)
  const move = (step: number) => {
    const count = visible().length
    if (!count) return
    const next = (activeIndex() + step + count) % count
    setActiveIndex(next)
    list?.querySelector(`[data-index="${next}"]`)?.scrollIntoView({ block: "nearest" })
  }
  const onKeyDown = (event: KeyboardEvent) => {
    if (!open()) return
    if (event.key === "Escape") {
      event.preventDefault()
      event.stopPropagation()
      hide()
    } else if (event.key === "ArrowDown") {
      event.preventDefault()
      move(1)
    } else if (event.key === "ArrowUp") {
      event.preventDefault()
      move(-1)
    } else if (event.key === "Enter") {
      const item = visible()[activeIndex()]
      if (!item) return
      event.preventDefault()
      choose(item)
    }
  }
  const onPointerDown = (event: PointerEvent) => {
    if (open() && root && !root.contains(event.target as Node)) hide()
  }
  // CannonBolt: "/models" opens this picker. A source names another one, such as the "@" model list.
  const onOpenPicker = (event: Event) => {
    if ((event as CustomEvent<{ source?: string }>).detail?.source || !root?.getClientRects().length) return
    show()
  }
  onMount(() => {
    load()
    window.addEventListener("openModelPicker", onOpenPicker)
    window.addEventListener("focus", load)
    window.addEventListener(STRICT_EVENT, load)
    document.addEventListener("pointerdown", onPointerDown, true)
  })
  onCleanup(() => {
    unsubscribe()
    clearTimeout(retry)
    window.removeEventListener("openModelPicker", onOpenPicker)
    window.removeEventListener("focus", load)
    window.removeEventListener(STRICT_EVENT, load)
    document.removeEventListener("pointerdown", onPointerDown, true)
  })

  const manage = (tab: "combos" | "providers") => {
    hide()
    openControlCenter(tab)
  }
  const groups = createMemo(() => {
    const result: Array<{ title: string; note: string; items: Array<{ item: PickerOption; index: number }> }> = []
    visible().forEach((item, index) => {
      let group = result.find((entry) => entry.title === item.group)
      if (!group) {
        group = { title: item.group, note: item.note, items: [] }
        result.push(group)
      }
      group.items.push({ item, index })
    })
    return result
  })

  return (
    <div
      ref={root}
      classList={{
        "provider-model-selector": true,
        "is-active": active(),
        "is-stale": stale(),
        "has-options": options().length > 0,
      }}
      onKeyDown={onKeyDown}
    >
      <button
        class="provider-model-trigger"
        data-slot="popover-trigger"
        type="button"
        disabled={props.blocked}
        aria-expanded={open()}
        aria-haspopup="listbox"
        title={triggerTitle()}
        onClick={() => (open() ? hide() : show())}
      >
        <span class="provider-model-trigger-mark">
          <Icon name={triggerIcon()} size="small" />
        </span>
        <span class="provider-model-trigger-label">{triggerLabel()}</span>
        <span class="provider-model-trigger-chevron">
          <Icon name="chevron-down" size="small" />
        </span>
      </button>
      <Show when={open()}>
        <div class="provider-model-popover" role="dialog" aria-label="Gateway-Lite models">
          <header>
            <span class="provider-model-search">
              <Icon name="magnifying-glass" size="small" />
              <input
                ref={search}
                value={query()}
                placeholder={strict() ? "Search models" : "Search combos and models"}
                aria-label={strict() ? "Search models" : "Search combos and models"}
                aria-controls="provider-model-list"
                onInput={(event) => {
                  setQuery(event.currentTarget.value)
                  setActiveIndex(0)
                }}
              />
            </span>
            <button type="button" class="provider-model-icon" aria-label="Refresh" title="Refresh" onClick={load}>
              <Show when={loading()} fallback={<Icon name="refresh" size="small" />}>
                <span class="provider-model-spinner" aria-hidden="true" />
              </Show>
            </button>
          </header>
          <Show when={strict()}>
            <p class="provider-model-strict" classList={{ "provider-model-stale": mustPick() }} role="status">
              <Icon name={mustPick() ? "warning" : "circle-check"} size="small" />
              <span>
                <strong>Strict mode is on.</strong>
                {mustPick()
                  ? " Pick one model before you send: combos and Auto are not used."
                  : " Only the model you pick is used. Combos and Auto are not listed."}
              </span>
            </p>
          </Show>
          <Show when={stale() && !mustPick()}>
            <p class="provider-model-stale" role="status">
              <Icon name="warning" size="small" />
              <span>
                <strong>{staleLabel()}</strong>
                {staleCombo()
                  ? " was switched off or removed. Choose another combo or model."
                  : " is not ready for agents any more. Reconnect its provider, or choose another below."}
              </span>
            </p>
          </Show>
          <div
            ref={list}
            id="provider-model-list"
            class="provider-model-list"
            role="listbox"
            aria-label={strict() ? "Models" : "Combos and models"}
          >
            <Show
              when={visible().length > 0}
              fallback={
                <p class="provider-model-empty">
                  {!loaded()
                    ? "Loading your combos and models…"
                    : loadError()
                      ? loadError()
                      : query()
                        ? `Nothing matches “${query()}”.`
                        : "No model is ready for agents yet. Test a model in Providers and add it to Agent, or build a combo."}
                </p>
              }
            >
              <For each={groups()}>
                {(group) => (
                  <section>
                    <h4>
                      {group.title}
                      <span>{group.note}</span>
                    </h4>
                    <For each={group.items}>
                      {({ item, index }) => {
                        const isSelected = () => isPicked(item)
                        return (
                          <button
                            type="button"
                            role="option"
                            data-index={index}
                            disabled={registering() !== ""}
                            aria-selected={isSelected()}
                            title={item.kind === "add" ? "Adds this model to Agent and selects it" : undefined}
                            classList={{
                              "provider-model-option": true,
                              selected: isSelected(),
                              active: activeIndex() === index,
                            }}
                            onMouseEnter={() => setActiveIndex(index)}
                            onClick={() => choose(item)}
                          >
                            <span class="provider-model-option-icon">
                              <Icon
                                name={
                                  item.kind === "auto" || item.kind === "default"
                                    ? "star"
                                    : item.kind === "combo"
                                      ? "layers"
                                      : "models"
                                }
                                size="small"
                              />
                            </span>
                            <span class="provider-model-option-text">
                              <span class="provider-model-option-name">{item.name}</span>
                              <small
                                classList={{
                                  "provider-model-option-id":
                                    item.kind === "model" || item.kind === "direct" || item.kind === "add",
                                }}
                              >
                                {item.detail}
                              </small>
                            </span>
                            <Show
                              when={registering() === item.modelID}
                              fallback={
                                <Show
                                  when={item.kind === "add"}
                                  fallback={
                                    <Show when={isSelected()}>
                                      <Icon name="check-small" size="small" />
                                    </Show>
                                  }
                                >
                                  <span class="provider-model-option-add">
                                    <Icon name="plus-small" size="small" />
                                    Add
                                  </span>
                                </Show>
                              }
                            >
                              <span class="provider-model-spinner" aria-hidden="true" />
                            </Show>
                          </button>
                        )
                      }}
                    </For>
                  </section>
                )}
              </For>
            </Show>
          </div>
          <Show when={registerError()}>
            <p class="provider-model-error" role="alert">
              {registerError()}
            </p>
          </Show>
          <Show when={controlCenterAvailable()}>
            <footer>
              <button type="button" onClick={() => manage("combos")}>
                <Icon name="layers" size="small" />
                Manage combos
              </button>
              <button type="button" onClick={() => manage("providers")}>
                <Icon name="providers" size="small" />
                Providers
              </button>
              <span class="provider-model-keys">
                <kbd>↑</kbd>
                <kbd>↓</kbd> move · <kbd>Enter</kbd> choose
              </span>
            </footer>
          </Show>
        </div>
      </Show>
    </div>
  )
}

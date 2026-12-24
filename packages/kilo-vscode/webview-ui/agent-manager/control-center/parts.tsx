/** @jsxImportSource solid-js */
/** Small building blocks the Control Center panels share. */
import { For, Show, createSignal, onCleanup, onMount, type JSX } from "solid-js"
import { Icon } from "@kilocode/kilo-ui/icon"
import { rangeOptions, type Tone } from "./format"
import { EmptyArt, type EmptyArtKind } from "./empty-art"
import type { UsageRange } from "./types"

export function PanelHeader(props: { title: string; summary: string; back?: () => void; children?: JSX.Element }) {
  return (
    <header class="am-cc-head">
      <Show when={props.back}>
        <button type="button" class="am-cc-icon-btn am-cc-back" aria-label="Back" title="Back" onClick={() => props.back?.()}>
          <Icon name="arrow-left" size="small" />
        </button>
      </Show>
      <div class="am-cc-head-text">
        <h2>{props.title}</h2>
        <p>{props.summary}</p>
      </div>
      <div class="am-cc-head-actions">{props.children}</div>
    </header>
  )
}

export function RangeTabs(props: { value: UsageRange; onChange: (range: UsageRange) => void; label?: string }) {
  return (
    <div class="am-cc-segment" role="radiogroup" aria-label={props.label ?? "Time range"}>
      <For each={rangeOptions}>
        {(option) => (
          <button
            type="button"
            role="radio"
            aria-checked={props.value === option.id}
            title={option.title}
            classList={{ "am-cc-segment-on": props.value === option.id }}
            onClick={() => props.onChange(option.id)}
          >
            {option.label}
          </button>
        )}
      </For>
    </div>
  )
}

export function Toggle(props: { checked: boolean; label: string; disabled?: boolean; onChange: (checked: boolean) => void }) {
  return (
    <label class="am-cc-toggle" title={props.label}>
      <input
        type="checkbox"
        role="switch"
        aria-label={props.label}
        checked={props.checked}
        disabled={props.disabled}
        onChange={(event) => props.onChange(event.currentTarget.checked)}
      />
      <span class="am-cc-toggle-track" aria-hidden="true" />
    </label>
  )
}

export function ToneDot(props: { tone: Tone; label?: string }) {
  return (
    <span
      class="am-cc-dot"
      classList={{
        "am-cc-tone-good": props.tone === "good",
        "am-cc-tone-warn": props.tone === "warn",
        "am-cc-tone-bad": props.tone === "bad",
        "am-cc-tone-muted": props.tone === "muted",
      }}
      role={props.label ? "img" : undefined}
      aria-label={props.label}
      aria-hidden={props.label ? undefined : "true"}
    />
  )
}

export type Notice = { tone: "good" | "bad" | "info"; text: string }

/** A short-lived status line under the panel header. */
export function NoticeBar(props: { notice: Notice | undefined; onDismiss: () => void }) {
  return (
    <Show when={props.notice}>
      {(notice) => (
        <div
          class="am-cc-notice"
          classList={{ "am-cc-notice-good": notice().tone === "good", "am-cc-notice-bad": notice().tone === "bad" }}
          role={notice().tone === "bad" ? "alert" : "status"}
        >
          <Icon name={notice().tone === "good" ? "circle-check" : notice().tone === "bad" ? "warning" : "help"} size="small" />
          <span>{notice().text}</span>
          <button type="button" class="am-cc-icon-btn" aria-label="Dismiss" title="Dismiss" onClick={props.onDismiss}>
            <Icon name="close-small" size="small" />
          </button>
        </div>
      )}
    </Show>
  )
}

/** Notices clear themselves; errors stay until dismissed or replaced. */
export function createNotice() {
  const [notice, setNotice] = createSignal<Notice>()
  let timer: ReturnType<typeof setTimeout> | undefined
  const show = (next: Notice | undefined) => {
    clearTimeout(timer)
    setNotice(next)
    if (next && next.tone !== "bad") timer = setTimeout(() => setNotice(undefined), 6000)
  }
  onCleanup(() => clearTimeout(timer))
  return [notice, show] as const
}

/** A confirmation that blocks the panel until answered. Escape cancels it, not the Control Center. */
export function ConfirmDialog(props: {
  title: string
  body: string
  confirm: string
  danger?: boolean
  busy?: boolean
  onConfirm: () => void
  onCancel: () => void
}) {
  let confirmButton: HTMLButtonElement | undefined
  const onKey = (event: KeyboardEvent) => {
    if (event.key !== "Escape") return
    event.preventDefault()
    event.stopPropagation()
    props.onCancel()
  }
  onMount(() => {
    window.addEventListener("keydown", onKey, true)
    confirmButton?.focus()
  })
  onCleanup(() => window.removeEventListener("keydown", onKey, true))
  return (
    <div class="am-cc-confirm-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) props.onCancel() }}>
      <div class="am-cc-confirm" role="alertdialog" aria-modal="true" aria-label={props.title}>
        <h3>{props.title}</h3>
        <p>{props.body}</p>
        <div class="am-cc-confirm-actions">
          <button type="button" class="am-cc-btn" onClick={props.onCancel}>Cancel</button>
          <button
            ref={confirmButton}
            type="button"
            class="am-cc-btn"
            classList={{ "am-cc-btn-danger": props.danger, "am-cc-btn-primary": !props.danger }}
            disabled={props.busy}
            onClick={props.onConfirm}
          >
            {props.confirm}
          </button>
        </div>
      </div>
    </div>
  )
}

/** An empty or failed panel: a drawing (or an icon), what is going on, and what to do next (the children). */
export function EmptyState(props: {
  icon?: string
  art?: EmptyArtKind
  title: string
  body: string
  children?: JSX.Element
}) {
  return (
    <div class="am-cc-empty" role={props.art === "error" ? "alert" : undefined}>
      <Show
        when={props.art}
        fallback={
          <span class="am-cc-empty-mark">
            <Icon name={(props.icon ?? "layers") as "layers"} />
          </span>
        }
      >
        {(art) => <EmptyArt kind={art()} />}
      </Show>
      <h3>{props.title}</h3>
      <p>{props.body}</p>
      <Show when={props.children}><div class="am-cc-empty-actions">{props.children}</div></Show>
    </div>
  )
}

/** Placeholder rows while the first answer is on its way. */
export function Skeleton(props: { rows?: number }) {
  return (
    <div class="am-cc-skeleton" aria-busy="true" aria-label="Loading">
      <For each={Array.from({ length: props.rows ?? 3 })}>{() => <div class="am-cc-skeleton-row" />}</For>
    </div>
  )
}

/** Copies text, falling back to a hidden text area where the clipboard API is unavailable. */
export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text)
    return true
  } catch {
    const area = document.createElement("textarea")
    area.value = text
    area.setAttribute("readonly", "")
    area.style.position = "fixed"
    area.style.opacity = "0"
    document.body.appendChild(area)
    area.select()
    const copied = document.execCommand("copy")
    area.remove()
    return copied
  }
}

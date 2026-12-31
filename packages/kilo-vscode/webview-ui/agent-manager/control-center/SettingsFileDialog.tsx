/** @jsxImportSource solid-js */
// kilocode_change - new file (CannonBolt GW-038): settings to a file, and back from one
import { Icon } from "@kilocode/kilo-ui/icon"
import { For, Show, createSignal, onCleanup, onMount } from "solid-js"
import type { GatewayClient } from "./gateway-client"
import {
  MAX_FILE_BYTES,
  areaLabel,
  countText,
  hasComboConflict,
  importChanges,
  importGroups,
  readSettings,
  unmasksSecrets,
  waitingText,
  type ExportResult,
  type ImportItem,
  type ImportResult,
} from "./settings-file"

/** The save dialog waits for you, so the request does too. */
const SAVE_TIMEOUT_MS = 30 * 60_000

type Busy = "export" | "preview" | "import"
type Notice = { tone: "good" | "bad"; text: string }
/** The file being looked at, and what importing it would do. */
type Preview = { name: string; file: unknown; items: ImportItem[] }

export function SettingsFileDialog(props: {
  client: GatewayClient
  /** Something was imported: what the Control Center shows is out of date. */
  onImported: () => void
  openProviders: () => void
  onClose: () => void
}) {
  const [busy, setBusy] = createSignal<Busy>()
  const [notice, setNotice] = createSignal<Notice>()
  const [replace, setReplace] = createSignal(false)
  const [preview, setPreview] = createSignal<Preview>()
  const [done, setDone] = createSignal<ImportResult>()
  let dialog: HTMLDivElement | undefined
  let input: HTMLInputElement | undefined

  // While an import is being saved the dialog stays, so its result is seen.
  const close = () => {
    if (busy() !== "import") props.onClose()
  }
  const onKey = (event: KeyboardEvent) => {
    if (event.key !== "Escape") return
    event.preventDefault()
    event.stopPropagation()
    close()
  }
  onMount(() => {
    window.addEventListener("keydown", onKey, true)
    dialog?.focus()
  })
  onCleanup(() => window.removeEventListener("keydown", onKey, true))

  /** Runs one request at a time and says in the dialog when it failed. */
  const run = async (kind: Busy, work: () => Promise<void>): Promise<boolean> => {
    if (busy()) return false
    setBusy(kind)
    setNotice(undefined)
    try {
      await work()
      return true
    } catch (error) {
      setNotice({ tone: "bad", text: error instanceof Error ? error.message : String(error) })
      return false
    } finally {
      setBusy(undefined)
    }
  }
  const refuse = (text: string) => setNotice({ tone: "bad", text })

  const save = () =>
    run("export", async () => {
      const result = await props.client.request<ExportResult>("settings.export", { timeoutMs: SAVE_TIMEOUT_MS })
      if (result.saved) setNotice({ tone: "good", text: `Saved to ${result.path ?? "the file you chose"}.` })
    })

  const look = (name: string, file: unknown, replaceCombos: boolean) =>
    run("preview", async () => {
      const result = await props.client.request<ImportResult>("settings.import", { payload: { file, replaceCombos } })
      setPreview({ name, file, items: result.items })
      setReplace(replaceCombos)
    })

  const choose = async (field: HTMLInputElement) => {
    const picked = field.files?.[0]
    if (!picked) return
    setNotice(undefined)
    setDone(undefined)
    setPreview(undefined)
    setReplace(false)
    const text = picked.size > MAX_FILE_BYTES ? undefined : await picked.text().catch(() => undefined)
    // The same file can be chosen again after it was corrected.
    field.value = ""
    if (picked.size > MAX_FILE_BYTES) return refuse("That file is too large to be a CannonBolt settings file.")
    if (text === undefined) return refuse("The file could not be read.")
    const read = readSettings(text)
    if ("error" in read) return refuse(read.error)
    await look(picked.name, read.file, false)
  }

  const toggleReplace = async (box: HTMLInputElement) => {
    const current = preview()
    if (!current) return
    await look(current.name, current.file, box.checked)
    // A preview that failed leaves the choice as it was, and so the box.
    box.checked = replace()
  }

  const apply = () =>
    run("import", async () => {
      const result = await props.client.request<ImportResult>("settings.import", {
        payload: { file: preview()?.file, replaceCombos: replace(), apply: true },
      })
      setPreview(undefined)
      setReplace(false)
      setDone(result)
      props.onImported()
    })

  const items = () => preview()?.items ?? []
  const changes = () => importChanges(items())
  return (
    <div
      class="am-cc-confirm-backdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) close()
      }}
    >
      <div
        ref={dialog}
        class="am-cc-confirm am-cc-settings-file"
        role="dialog"
        aria-modal="true"
        aria-label="Back up or restore settings"
        tabIndex={-1}
      >
        <h3>Back up or restore settings</h3>
        <div class="am-cc-settings-row">
          <div>
            <strong>Export</strong>
            <p>
              Saves your combos, providers, account names and settings to a file. Keys and sign-ins are never in it.
            </p>
          </div>
          <button type="button" class="am-cc-btn" disabled={busy() !== undefined} onClick={save}>
            {busy() === "export" ? "Exporting…" : "Export…"}
          </button>
        </div>
        <div class="am-cc-settings-row">
          <div>
            <strong>Import</strong>
            <p>Adds what is missing here. You see every change first, and nothing of yours is removed.</p>
          </div>
          <button type="button" class="am-cc-btn" disabled={busy() !== undefined} onClick={() => input?.click()}>
            {busy() === "preview" ? "Reading…" : "Choose file…"}
          </button>
          <input
            ref={input}
            type="file"
            accept=".json,application/json"
            class="am-cc-hidden"
            onChange={(event) => void choose(event.currentTarget)}
          />
        </div>
        <Show when={notice()}>
          {(value) => (
            <div
              classList={{
                "am-cc-notice": true,
                "am-cc-notice-good": value().tone === "good",
                "am-cc-notice-bad": value().tone === "bad",
              }}
              role={value().tone === "bad" ? "alert" : "status"}
            >
              <Icon name={value().tone === "bad" ? "warning" : "check"} size="small" />
              <span>{value().text}</span>
            </div>
          )}
        </Show>
        <Show when={preview()}>
          {(value) => (
            <div class="am-cc-settings-preview" role="region" aria-label="What the import does" tabIndex={0}>
              <Show when={!value().items.length}>
                <p>Everything in {value().name} is here already. There is nothing to import.</p>
              </Show>
              <For each={importGroups(value().items)}>
                {(group) => (
                  <section>
                    <h4>
                      {group.title} <span>{group.items.length}</span>
                    </h4>
                    <ul>
                      <For each={group.items}>
                        {(item) => (
                          <li>
                            <small>{areaLabel(item)}</small>
                            <strong title={item.name}>{item.name}</strong>
                            <span title={item.detail}>{item.detail}</span>
                          </li>
                        )}
                      </For>
                    </ul>
                  </section>
                )}
              </For>
            </div>
          )}
        </Show>
        <Show when={unmasksSecrets(items())}>
          <div class="am-cc-notice am-cc-notice-bad" role="alert">
            <Icon name="warning" size="small" />
            <span>
              This file turns off "Mask secrets in prompts": keys the agent has read would leave this computer.
            </span>
          </div>
        </Show>
        <Show when={done()}>
          {(result) => (
            <div class="am-cc-notice am-cc-notice-good" role="status">
              <Icon name="check" size="small" />
              <span>
                Imported {countText(importChanges(result().items), "change")}. {waitingText(result().waiting)}
              </span>
              <Show when={result().waiting?.length}>
                <button type="button" class="am-cc-btn" onClick={props.openProviders}>
                  Open Providers
                </button>
              </Show>
            </div>
          )}
        </Show>
        <div class="am-cc-confirm-actions">
          <Show when={replace() || hasComboConflict(items())}>
            <label class="am-cc-check">
              <input
                type="checkbox"
                checked={replace()}
                disabled={busy() !== undefined}
                onChange={(event) => void toggleReplace(event.currentTarget)}
              />
              Replace my combos that have the same ID
            </label>
          </Show>
          <span class="am-cc-grow" />
          <button type="button" class="am-cc-btn" disabled={busy() === "import"} onClick={close}>
            {changes() ? "Cancel" : "Close"}
          </button>
          <Show when={changes()}>
            <button type="button" class="am-cc-btn am-cc-btn-primary" disabled={busy() !== undefined} onClick={apply}>
              {busy() === "import" ? "Importing…" : `Import ${countText(changes(), "change")}`}
            </button>
          </Show>
        </div>
      </div>
    </div>
  )
}

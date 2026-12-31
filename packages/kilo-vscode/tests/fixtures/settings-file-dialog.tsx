/** @jsxImportSource solid-js */
// kilocode_change - new file (CannonBolt GW-038): the settings dialog of the Control Center, rendered.
import assert from "node:assert/strict"
import { Window } from "happy-dom"

const window = new Window({ url: "https://kilo.test" })
Object.defineProperty(window, "origin", { value: window.location.origin })
Object.assign(globalThis, {
  window,
  document: window.document,
  navigator: window.navigator,
  Node: window.Node,
  Element: window.Element,
  HTMLElement: window.HTMLElement,
  HTMLButtonElement: window.HTMLButtonElement,
  HTMLInputElement: window.HTMLInputElement,
  HTMLHeadElement: window.HTMLHeadElement,
  SVGElement: window.SVGElement,
  ShadowRoot: window.ShadowRoot,
  CustomEvent: window.CustomEvent,
  MessageEvent: window.MessageEvent,
  PointerEvent: window.PointerEvent,
  MouseEvent: window.MouseEvent,
  KeyboardEvent: window.KeyboardEvent,
  Event: window.Event,
  MutationObserver: window.MutationObserver,
  ResizeObserver: window.ResizeObserver,
  IntersectionObserver: window.IntersectionObserver,
  requestAnimationFrame: window.requestAnimationFrame.bind(window),
  cancelAnimationFrame: window.cancelAnimationFrame.bind(window),
  getComputedStyle: window.getComputedStyle.bind(window),
})

const { render } = await import("solid-js/web")
const { SettingsFileDialog } = await import("../../webview-ui/agent-manager/control-center/SettingsFileDialog")
type Client = Parameters<typeof SettingsFileDialog>[0]["client"]
type Payload = { file?: unknown; replaceCombos?: boolean; apply?: boolean }

const settle = () => new Promise((resolve) => setTimeout(resolve, 20))
const FILE = { kind: "cannonbolt.settings", version: 1 }
const ADD = { area: "account", id: "work", name: "Groq: Work", action: "add" }
const KEEP = { area: "combo", id: "duo", name: "Duo", action: "keep", detail: "Yours with the same ID stays" }
const REPLACED = { ...KEEP, action: "change", detail: "Replaces yours with the same ID" }

const mount = async (answer: (action: string, payload: Payload) => Promise<unknown>) => {
  const calls: Array<[string, Payload | undefined, number | undefined]> = []
  const events: string[] = []
  const root = document.createElement("div")
  document.body.append(root)
  const client = {
    request: (action: string, options?: { payload?: Payload; timeoutMs?: number }) => {
      calls.push([action, options?.payload, options?.timeoutMs])
      return answer(action, options?.payload ?? {})
    },
  } as unknown as Client
  const dispose = render(
    () => (
      <SettingsFileDialog
        client={client}
        onImported={() => events.push("imported")}
        openProviders={() => events.push("providers")}
        onClose={() => events.push("close")}
      />
    ),
    root,
  )
  await settle()
  const text = () => root.textContent ?? ""
  const button = (name: string) =>
    [...root.querySelectorAll("button")].find((item) => item.textContent?.trim() === name)
  const click = async (name: string) => {
    const found = button(name)
    assert.ok(found, `no button "${name}" in: ${text()}`)
    found.click()
    await settle()
  }
  const choose = async (content: string, size = content.length) => {
    const input = root.querySelector<HTMLInputElement>('input[type="file"]')!
    const file = { name: "settings.json", size, text: async () => content }
    Object.defineProperty(input, "files", { value: [file], configurable: true })
    input.dispatchEvent(new Event("change", { bubbles: true }))
    await settle()
  }
  const box = () => root.querySelector<HTMLInputElement>('input[type="checkbox"]')
  const tick = async (checked: boolean) => {
    box()!.checked = checked
    box()!.dispatchEvent(new Event("change", { bubbles: true }))
    await settle()
  }
  const escape = async () => {
    window.dispatchEvent(new window.KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }))
    await settle()
  }
  const alert = () => root.querySelector('[role="alert"]')?.textContent
  return { calls, events, text, button, click, choose, box, tick, escape, alert, dispose }
}

// Export: waits for the save dialog, says where the file is, and nothing when it was closed.
{
  let saved: unknown = { saved: true, path: "D:\\backup\\mine.json" }
  const page = await mount(async () => saved)
  await page.click("Export…")
  assert.equal(page.calls[0]![0], "settings.export")
  assert.ok(page.calls[0]![2]! >= 10 * 60_000, "a save dialog may stay open for a while")
  assert.match(page.text(), /Saved to D:\\backup\\mine\.json/)
  saved = { saved: false }
  await page.click("Export…")
  assert.doesNotMatch(page.text(), /Saved to/)
  page.dispose()
}

// Import: a preview first, your choice about your own combos, then the import and who needs a key.
{
  const page = await mount(async (_action, payload) => ({
    applied: payload.apply === true,
    items: [ADD, payload.replaceCombos ? REPLACED : KEEP],
    ...(payload.apply ? { waiting: [{ provider: "Groq", account: "Work" }] } : {}),
  }))
  assert.equal(page.box(), null)
  await page.choose(JSON.stringify(FILE))
  assert.deepEqual(page.calls[0]!.slice(0, 2), ["settings.import", { file: FILE, replaceCombos: false }])
  assert.match(page.text(), /Will be added 1AccountGroq: Work/)
  assert.match(page.text(), /Yours stays 1ComboDuoYours with the same ID stays/)
  assert.deepEqual(page.events, [])
  await page.tick(true)
  assert.deepEqual(page.calls[1]![1], { file: FILE, replaceCombos: true })
  assert.match(page.text(), /Will change 1ComboDuo/)
  await page.click("Import 2 changes")
  assert.deepEqual(page.calls[2]![1], { file: FILE, replaceCombos: true, apply: true })
  assert.deepEqual(page.events, ["imported"])
  assert.match(page.text(), /Imported 2 changes\. 1 account needs its key: Groq \(Work\)/)
  assert.equal(page.box(), null)
  await page.click("Open Providers")
  assert.deepEqual(page.events, ["imported", "providers"])
  page.dispose()
}

// A preview that fails after the box was ticked: the box goes back to what the list shows.
{
  let fail = false
  const page = await mount(async () => {
    if (fail) throw new Error("Gateway-Lite took too long to answer. Try again.")
    return { applied: false, items: [ADD, KEEP] }
  })
  await page.choose(JSON.stringify(FILE))
  fail = true
  await page.tick(true)
  assert.equal(page.box()!.checked, false)
  assert.equal(page.alert(), "Gateway-Lite took too long to answer. Try again.")
  assert.ok(page.button("Import 1 change"))
  page.dispose()
}

// Nothing new, a wrong file, a huge one, and one the gateway refuses.
{
  const page = await mount(async (_action, payload) => {
    if ((payload.file as { version?: number }).version === 2)
      throw new Error("This file comes from a newer CannonBolt. Update CannonBolt, then import it again.")
    return { applied: false, items: [] }
  })
  await page.choose(JSON.stringify(FILE))
  assert.match(page.text(), /Everything in settings\.json is here already/)
  assert.equal(page.button("Cancel"), undefined)
  await page.choose("not json")
  assert.equal(page.alert(), "This is not a CannonBolt settings file.")
  assert.doesNotMatch(page.text(), /is here already/)
  await page.choose("{}", 6_000_000)
  assert.match(page.alert() ?? "", /too large/)
  assert.equal(page.calls.length, 1)
  await page.choose(JSON.stringify({ ...FILE, version: 2 }))
  assert.match(page.alert() ?? "", /newer CannonBolt/)
  await page.escape()
  assert.deepEqual(page.events, ["close"])
  page.dispose()
}

// A file that turns masking off says so. While an import is saved, Escape does not hide its result.
{
  let finish: (value: unknown) => void = () => undefined
  const items = [
    { area: "preference", id: "maskSecrets", name: "Mask secrets in prompts", action: "change", detail: "off" },
  ]
  const page = await mount((_action, payload) =>
    payload.apply ? new Promise((resolve) => (finish = resolve)) : Promise.resolve({ applied: false, items }),
  )
  await page.choose(JSON.stringify(FILE))
  assert.match(page.alert() ?? "", /turns off "Mask secrets in prompts"/)
  await page.click("Import 1 change")
  await page.escape()
  assert.deepEqual(page.events, [])
  finish({ applied: true, items, waiting: [] })
  await settle()
  assert.match(page.text(), /Imported 1 change\./)
  assert.equal(page.button("Open Providers"), undefined)
  await page.escape()
  assert.deepEqual(page.events, ["imported", "close"])
  page.dispose()
}

process.exit(0)

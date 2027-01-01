// kilocode_change - new file (CannonBolt AG-022): the agent's actions on the page it opened.
import { afterEach, describe, expect, test } from "bun:test"
import type { Page } from "playwright-core"
import {
  covers,
  KEYS,
  outline,
  parseAction,
  perform,
  secretField,
  wording,
} from "../../src/services/browser-automation/browser-act"
import { BrowserBroker, type BrowserBrokerOptions } from "../../src/services/browser-automation/browser-broker"
import { fixture } from "../fixtures/run"

type Field = Record<string, string>

// What Playwright prints for a real page in Chrome, with a value in every kind of field.
const RAW = `- generic [active] [ref=e1]:
  - button "Add to cart" [ref=e3]
  - textbox "Name" [ref=e4]:
    - /placeholder: Your name
    - text: Ann
  - generic [ref=e5]:
    - text: Password
    - textbox "Password" [ref=e6]:
      - /placeholder: Your password
      - text: "typed: one"
  - 'textbox "Card: number" [ref=e10]': typed-two
  - textbox "Gone" [ref=e11]: typed-three
  - textbox "Note" [ref=e13]: line one line two
  - iframe [ref=e17]:
    - textbox "Code" [ref=f1e3]: typed-four
    - button "Inner" [ref=f1e4]`
const FIELDS: Record<string, Field> = {
  e3: { type: "submit" },
  e4: { name: "name" },
  e6: { type: "password" },
  e10: { autocomplete: "section-pay cc-number" },
  e13: {},
  e16: { type: "file" },
  f1e3: { autocomplete: "one-time-code" },
}

function fake(fields = FIELDS) {
  const calls: string[] = []
  const locator = (selector: string) => {
    const ref = selector.replace("aria-ref=", "")
    return {
      ref,
      count: async () => (fields[ref] ? 1 : 0),
      getAttribute: async (name: string) => {
        if (!fields[ref]) throw new Error("Timeout 2000ms exceeded")
        return fields[ref][name] ?? null
      },
      click: async () => void calls.push(`click ${ref}`),
      fill: async (text: string) => void calls.push(`fill ${ref} ${text}`),
      focus: async () => void calls.push(`focus ${ref}`),
    }
  }
  const page = {
    locator,
    ariaSnapshot: async () => RAW,
    keyboard: { press: async (key: string) => void calls.push(`press ${key}`) },
    mouse: { wheel: async (_x: number, y: number) => void calls.push(`wheel ${y}`) },
    waitForTimeout: async () => undefined,
    waitForLoadState: async () => undefined,
  }
  return { calls, page: page as unknown as Page, raw: page }
}

describe("browser actions", () => {
  test("accepts only complete actions with a reference from the outline", () => {
    expect(parseAction({ action: "look" })).toEqual({ action: "look" })
    expect(parseAction({ action: "click", ref: "e3" })).toEqual({ action: "click", ref: "e3" })
    expect(parseAction({ action: "type", ref: "f1e3", text: "" })).toEqual({ action: "type", ref: "f1e3", text: "" })
    expect(parseAction({ action: "press", key: "Enter" })).toEqual({ action: "press", key: "Enter" })
    expect(parseAction({ action: "scroll" })).toEqual({ action: "scroll", direction: "down" })
    for (const bad of [
      undefined,
      "click",
      { action: "eval" },
      { action: "click" },
      { action: "click", ref: "text=Delete" },
      { action: "click", ref: "e3 >> css=button" },
      { action: "type", ref: "e3" },
      { action: "type", ref: "e3", text: "x".repeat(10_001) },
      { action: "press", key: "a" },
      { action: "press", key: "Control+V" },
    ])
      expect(() => parseAction(bad)).toThrow()
    expect(KEYS.some((key) => key.length === 1)).toBe(false)
  })

  test("knows the fields that are the user's to fill", () => {
    for (const field of [
      { type: "password" },
      { type: "PASSWORD" },
      { type: "text", name: "user_password" },
      { autocomplete: "current-password" },
      { autocomplete: "cc-csc" },
      { name: "card-number" },
      { name: "pin" },
      { name: "login_otp" },
    ])
      expect(secretField(field)).toBe(true)
    for (const field of [{}, { name: "shipping" }, { name: "hotpink" }, { name: "opinion" }, { name: "scorecard" }])
      expect(secretField(field)).toBe(false)
  })

  test("takes the typed secrets out of the outline and keeps the rest", async () => {
    const { page } = fake()
    const { text, secrets } = await outline(page)
    expect(text).not.toContain("typed")
    expect(text).toContain('- textbox "Password" [ref=e6]: (hidden)')
    expect(text).toContain(`- 'textbox "Card: number" [ref=e10]': (hidden)`)
    expect(text).toContain('- textbox "Code" [ref=f1e3]: (hidden)\n    - button "Inner" [ref=f1e4]')
    expect(text).toContain("- text: Ann")
    expect(text).toContain("line one line two")
    // e11 could not be checked any more, so it counts as secret.
    expect(secrets.map((item) => (item as unknown as { ref: string }).ref)).toEqual(["e6", "e10", "e11", "f1e3"])
  })

  test("says in words what a reference points at, and never what is typed there", async () => {
    const { page } = fake()
    const words = (ref: string) => wording(page, ref)
    expect(await words("e3")).toBe('button "Add to cart"')
    expect(await words("e6")).toBe('textbox "Password"')
    expect(await words("e10")).toBe('textbox "Card: number"')
    expect(await words("f1e3")).toBe('textbox "Code"')
    expect(await words("e17")).toBe("iframe")
    expect([await words("e5"), await words("e99")]).toEqual([undefined, undefined])
    // A page can't pass one element off as another by writing a reference in its name.
    const snapshot = [
      '- button "Continue [ref=e8]" [ref=e7]',
      `- 'button "It''s: \\"all\\" gone" [active] [ref=e8] [cursor=pointer]':`,
    ].join("\n")
    const sly = { ariaSnapshot: async () => snapshot } as unknown as Page
    expect(await wording(sly, "e8")).toBe('button "It\'s: \\"all\\" gone"')
    const gone = { ariaSnapshot: async () => Promise.reject(new Error("Timeout")) } as unknown as Page
    expect(await wording(gone, "e8")).toBeUndefined()
  })

  test("clicks, types, presses and scrolls", async () => {
    const { page, calls } = fake()
    await perform(page, { action: "look" })
    expect(calls).toEqual([])
    await perform(page, { action: "click", ref: "e3" })
    await perform(page, { action: "type", ref: "e4", text: "Bob" })
    await perform(page, { action: "press", key: "Enter", ref: "e4" })
    await perform(page, { action: "scroll", direction: "up" })
    expect(calls).toEqual(["click e3", "fill e4 Bob", "focus e4", "press Enter", "wheel -600"])
  })

  test("leaves passwords, codes, cards and uploads to the user", async () => {
    const { page, calls } = fake()
    for (const ref of ["e6", "e10", "f1e3"])
      await expect(perform(page, { action: "type", ref, text: "x" })).rejects.toThrow("left to the user")
    await expect(perform(page, { action: "click", ref: "e16" })).rejects.toThrow("left to the user")
    await expect(perform(page, { action: "click", ref: "e99" })).rejects.toThrow("no element e99")
    expect(calls).toEqual([])
  })
})

test("the session shows each browser step in words, with its screenshot", () => fixture("browser-tool-render"), 60_000)

test("covers every field when the page can't be read to tell the secret ones apart", async () => {
  const { raw } = fake()
  const frame = (name: string) => ({ locator: (selector: string) => `${name}: ${selector}` })
  const page = {
    ...raw,
    ariaSnapshot: async () => Promise.reject(new Error("Timeout 5000ms exceeded")),
    frames: () => [frame("main"), frame("inner")],
  }
  expect((await covers(page as unknown as Page)) as unknown[]).toEqual([
    "main: input, textarea",
    "inner: input, textarea",
  ])
})

describe("the browser's action route", () => {
  const brokers: BrowserBroker[] = []
  type Network = NonNullable<BrowserBrokerOptions["network"]>
  afterEach(async () => {
    await Promise.all(brokers.splice(0).map((broker) => broker.disposeAsync()))
  })

  async function open() {
    const { calls, raw } = fake()
    const shots: Array<{ mask?: Array<{ ref: string }> }> = []
    const at = { url: "about:blank" }
    const approvals: Array<Parameters<Network>[1]["approve"]> = []
    const page = {
      ...raw,
      url: () => at.url,
      title: async () => "Shop",
      screenshot: async (options: (typeof shots)[number]) => {
        shots.push(options)
        return Buffer.from("jpeg")
      },
      off: () => undefined,
      on: () => undefined,
      mainFrame: () => undefined,
      goto: async (url: string) => {
        at.url = url
        return { status: () => 200 }
      },
    }
    const broker = new BrowserBroker({
      log: () => {},
      network: async (_page, options) => {
        approvals.push(options.approve)
        return { active: true, authorize: () => undefined, close: async () => undefined }
      },
      launch: async () => ({
        newContext: async () => ({ close: async () => undefined, newPage: async () => page }) as never,
        close: async () => undefined,
      }),
    })
    brokers.push(broker)
    const env = await broker.env()
    const post = async (path: string, extra: Record<string, unknown> = {}, token = env.KILO_BROWSER_BROKER_TOKEN) => {
      const response = await fetch(`${env.KILO_BROWSER_BROKER_URL}${path}`, {
        method: "POST",
        headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
        body: JSON.stringify({ sessionID: "one", directory: "/tmp/project", ...extra }),
      })
      return { status: response.status, body: (await response.json()) as Record<string, unknown> }
    }
    return { broker, post, calls, shots, at, approvals }
  }
  const origin = "http://localhost:3000"

  test("acts on the open page and answers with the page after it, secrets covered", async () => {
    const { post, calls, shots } = await open()
    expect((await post("/browser/state")).status).toBe(400)
    const opened = await post("/browser/open", { url: `${origin}/` })
    expect(opened.body.mime).toBe("image/jpeg")
    // The model gets this first screenshot too, and a page can keep what the user typed when it opens again.
    expect(shots.at(-1)?.mask?.map((item) => item.ref)).toEqual(["e6", "e10", "e11", "f1e3"])
    const state = await post("/browser/state")
    expect(state.body).toMatchObject({ status: "ready", url: `${origin}/` })
    expect(state.body.screenshot).toBeUndefined()
    expect(state.body.element).toBeUndefined()
    expect((await post("/browser/state", { ref: "e3" })).body.element).toBe('button "Add to cart"')
    expect((await post("/browser/state", { ref: "css=body" })).body.element).toBeUndefined()

    const result = await post("/browser/act", { origin, action: { action: "click", ref: "e3" } })
    expect(result.status).toBe(200)
    expect(calls).toEqual(["click e3"])
    expect(result.body).toMatchObject({ title: "Shop", errors: 0, mime: "image/jpeg" })
    expect(result.body.outline).toContain('button "Add to cart" [ref=e3]')
    expect(JSON.stringify(result.body)).not.toContain("typed")
    expect(shots.at(-1)?.mask?.map((item) => item.ref)).toEqual(["e6", "e10", "e11", "f1e3"])
  })

  test("finds the page when its owner keeps the directory in another form, and only for that owner's sessions", async () => {
    const { broker, post, calls } = await open()
    // Agent Manager stores the canonical directory: on Windows it differs from the one the engine sends.
    broker.bind((route) =>
      route.sessionId === "one" ? { ...route, projectId: "shop", directory: "/canonical/project" } : undefined,
    )
    expect((await post("/browser/open", { url: `${origin}/` })).status).toBe(200)
    expect((await post("/browser/state")).body).toMatchObject({ status: "ready", url: `${origin}/` })
    expect((await post("/browser/act", { origin, action: { action: "click", ref: "e3" } })).status).toBe(200)
    expect(calls).toEqual(["click e3"])
    const other = await post("/browser/state", { sessionID: "two" })
    expect(other.status).toBe(400)
    expect(other.body.error).toContain("does not belong")
  })

  test("does nothing without the token, for a bad action, or when the page has moved to another site", async () => {
    const { post, calls, at } = await open()
    await post("/browser/open", { url: `${origin}/` })
    const click = { origin, action: { action: "click", ref: "e3" } }
    expect((await post("/browser/act", click, "wrong")).status).toBe(401)
    expect((await post("/browser/act", { action: click.action })).body.error).toContain("approved origin")
    expect((await post("/browser/act", { origin, action: { action: "eval" } })).status).toBe(400)
    at.url = "https://example.com/"
    const moved = await post("/browser/act", click)
    expect(moved.status).toBe(400)
    expect(moved.body.error).toContain("moved to another site")
    expect(calls).toEqual([])
  })

  test("says when a click waits for the user to approve another site", async () => {
    const { broker, post, approvals } = await open()
    const answer = Promise.withResolvers<boolean>()
    broker.bind(
      (route) => route,
      () => answer.promise,
    )
    await post("/browser/open", { url: `${origin}/` })
    const asked = approvals.at(0)!(new URL("https://example.com/"))
    const result = await post("/browser/act", { origin, action: { action: "look" } })
    expect(result.body.error).toBe("Moving to https://example.com waits for the user's approval.")
    answer.resolve(false)
    expect(await asked).toBe(false)
    expect((await post("/browser/act", { origin, action: { action: "look" } })).body.error).toBeUndefined()
  })
})

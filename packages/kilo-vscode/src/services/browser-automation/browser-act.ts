// kilocode_change - new file (CannonBolt AG-022): what the agent does on the page it opened: click, type, press, scroll, look.
import type { Locator, Page } from "playwright-core"

export type BrowserAction =
  | { action: "look" }
  | { action: "click"; ref: string }
  | { action: "type"; ref: string; text: string }
  | { action: "press"; key: string; ref?: string }
  | { action: "scroll"; direction: "up" | "down" }

type ActionPage = Pick<Page, "locator" | "ariaSnapshot" | "keyboard" | "mouse" | "waitForLoadState" | "waitForTimeout">

/** Named keys only: letters go through `type`, which refuses the fields the agent must not fill. */
export const KEYS = [
  "Enter",
  "Tab",
  "Escape",
  "Space",
  "Backspace",
  "Delete",
  "ArrowUp",
  "ArrowDown",
  "ArrowLeft",
  "ArrowRight",
  "Home",
  "End",
  "PageUp",
  "PageDown",
]
const REF = /^(?:f\d+)?e\d+$/
export const isRef = (value: unknown): value is string => typeof value === "string" && REF.test(value)
// A form field that has a value or children: `- textbox "Name" [ref=e4]: Ann`, quoted when the name has a colon.
const FIELD = /^(\s*- '?(?:textbox|searchbox|spinbutton|combobox)\b.*\[ref=((?:f\d+)?e\d+)\][^:]*):/
const MAX_TEXT = 10_000
const MAX_OUTLINE = 12_000
const HIDDEN = "(hidden)"

/** Checks what came over HTTP. Throws a sentence the agent can act on. */
export function parseAction(value: unknown): BrowserAction {
  const input = (value && typeof value === "object" ? value : {}) as Record<string, unknown>
  const ref = isRef(input.ref) ? input.ref : undefined
  if (input.ref !== undefined && !ref) throw new Error("`ref` must be a reference from the page outline, such as e12.")
  if (input.action === "look") return { action: "look" }
  if (input.action === "scroll") return { action: "scroll", direction: input.direction === "up" ? "up" : "down" }
  if (input.action === "click") {
    if (!ref) throw new Error("`click` needs a `ref` from the page outline.")
    return { action: "click", ref }
  }
  if (input.action === "type") {
    if (!ref || typeof input.text !== "string")
      throw new Error("`type` needs a `ref` from the page outline and `text`.")
    if (input.text.length > MAX_TEXT) throw new Error(`\`text\` is limited to ${MAX_TEXT} characters.`)
    return { action: "type", ref, text: input.text }
  }
  if (input.action === "press") {
    if (typeof input.key !== "string" || !KEYS.includes(input.key))
      throw new Error(`\`press\` needs a \`key\`: ${KEYS.join(", ")}.`)
    return { action: "press", key: input.key, ...(ref ? { ref } : {}) }
  }
  throw new Error("`action` must be look, click, type, press or scroll.")
}

/** Passwords, one-time codes and card details: never typed by the agent and never shown to it. */
export function secretField(field: { type?: string | null; autocomplete?: string | null; name?: string | null }) {
  if (field.type?.toLowerCase() === "password") return true
  if (/(?:^|\s)(?:current-password|new-password|one-time-code|cc-\S+)/i.test(field.autocomplete ?? "")) return true
  const name = field.name ?? ""
  if (/pass(?:word|wd|code|phrase)|secret|card.?num/i.test(name)) return true
  return /(?:^|[^a-z])(?:pwd|otp|cvc|cvv|pin)(?:[^a-z]|$)/i.test(name)
}

async function secret(target: Locator): Promise<boolean> {
  const read = (name: string) => target.getAttribute(name, { timeout: 2_000 })
  const [type, autocomplete, name, id] = await Promise.all(["type", "autocomplete", "name", "id"].map(read))
  return secretField({ type, autocomplete, name: `${name ?? ""} ${id ?? ""}` })
}

/**
 * The page as text: roles, names and a reference for each element. Playwright prints what is typed in every field, so
 * the value of a secret field is taken out, and the field is listed in `secrets` to be covered in the screenshot. A
 * field that cannot be checked any more counts as secret.
 */
export async function outline(page: ActionPage): Promise<{ text: string; secrets: Locator[] }> {
  const lines = (await page.ariaSnapshot({ mode: "ai", timeout: 5_000 })).split("\n")
  const result: string[] = []
  const secrets: Locator[] = []
  let below: number | undefined
  for (const line of lines) {
    const indent = line.length - line.trimStart().length
    if (below !== undefined && indent > below) continue
    below = undefined
    const field = FIELD.exec(line)
    const target = field && page.locator(`aria-ref=${field[2]}`)
    if (!target || !(await secret(target).catch(() => true))) {
      result.push(line)
      continue
    }
    secrets.push(target)
    result.push(`${field[1]}: ${HIDDEN}`)
    below = indent
  }
  const text = result.join("\n")
  if (text.length <= MAX_OUTLINE) return { text, secrets }
  const cut = text.slice(0, text.lastIndexOf("\n", MAX_OUTLINE))
  return { text: `${cut}\n(The outline is cut here: the page has more.)`, secrets }
}

/**
 * What a reference points at, in words: `button "Delete account"`. Never what is typed in a field. An element gets a
 * new reference when its name changes, so the words belong to the element that the action would reach. Undefined when
 * the page can't be read, has no such element, or the element says nothing about itself.
 */
export async function wording(page: Pick<Page, "ariaSnapshot">, ref: string): Promise<string | undefined> {
  const text = await page.ariaSnapshot({ mode: "ai", timeout: 5_000 }).catch(() => "")
  for (const line of text.split("\n")) {
    const item = /^\s*- (.*)$/.exec(line)?.[1]
    if (!item) continue
    // A key with a colon in it is in single quotes, and a quote inside them is doubled.
    const key = item.startsWith("'") ? item.slice(1).replace(/''/g, "'") : item
    // The name is read as one quoted string: a page can write "[ref=e3]" in a button's name.
    const node = /^([a-z]+)(?: ("(?:[^"\\]|\\.)*"))?((?: \[[^\]]*\])+)/.exec(key)
    if (!node?.[3].includes(` [ref=${ref}]`)) continue
    if (node[2]) return `${node[1]} ${node[2]}`
    return node[1] === "generic" ? undefined : node[1]
  }
  return undefined
}

/**
 * What to cover in a screenshot, because the model gets it: the secret fields, or every field when the page can't be
 * read to tell them apart.
 */
export async function covers(page: ActionPage & Pick<Page, "frames">): Promise<Locator[]> {
  const seen = await outline(page).catch(() => undefined)
  return seen?.secrets ?? page.frames().map((frame) => frame.locator("input, textarea"))
}

async function find(page: ActionPage, ref: string): Promise<Locator> {
  const target = page.locator(`aria-ref=${ref}`)
  if ((await target.count()) === 0)
    throw new Error(`There is no element ${ref} on the page now. Look at the page again.`)
  return target
}

/** Does one action, then waits until the page has settled. */
export async function perform(page: ActionPage, input: BrowserAction): Promise<void> {
  if (input.action === "look") return
  if (input.action === "scroll") await page.mouse.wheel(0, input.direction === "up" ? -600 : 600)
  if (input.action === "press") {
    if (input.ref) await (await find(page, input.ref)).focus({ timeout: 5_000 })
    await page.keyboard.press(input.key)
  }
  if (input.action === "click" || input.action === "type") {
    const target = await find(page, input.ref)
    const type = await target.getAttribute("type", { timeout: 2_000 })
    if (type?.toLowerCase() === "file") throw new Error("Choosing a file to upload is left to the user.")
    if (input.action === "click") await target.click({ timeout: 5_000 })
    if (input.action === "type") {
      if (await secret(target))
        throw new Error(
          "Passwords, codes and card details are left to the user: ask them to type it in the Browser panel.",
        )
      await target.fill(input.text, { timeout: 5_000 })
    }
  }
  await page.waitForTimeout(200)
  await page.waitForLoadState("domcontentloaded", { timeout: 10_000 }).catch(() => undefined)
  await page.waitForLoadState("networkidle", { timeout: 1_500 }).catch(() => undefined)
}

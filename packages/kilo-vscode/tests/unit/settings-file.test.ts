// kilocode_change - new file (CannonBolt GW-038): settings to a file, and back from one
import { describe, expect, it } from "bun:test"
import {
  hasComboConflict,
  importChanges,
  importGroups,
  readSettings,
  unmasksSecrets,
  waitingText,
  type ImportItem,
} from "../../webview-ui/agent-manager/control-center/settings-file"
import { accountMatchesFilter, accountStatus } from "../../webview-ui/agent-manager/provider-health"
import { fixture } from "../fixtures/run"

const item = (action: ImportItem["action"], area: ImportItem["area"] = "combo", rest: Partial<ImportItem> = {}) => ({
  area,
  id: "x",
  name: "X",
  action,
  ...rest,
})

describe("a settings import", () => {
  it("lists what it adds first, and what it can't take last", () => {
    const items = [item("skip"), item("keep"), item("change"), item("add"), item("add")]
    expect(importGroups(items).map((group) => [group.title, group.items.length])).toEqual([
      ["Will be added", 2],
      ["Will change", 1],
      ["Yours stays", 1],
      ["Can't be imported", 1],
    ])
    expect(importChanges(items)).toBe(3)
    expect(importGroups([])).toEqual([])
  })

  it("warns only when secrets would go out unmasked", () => {
    expect(unmasksSecrets([item("change", "preference", { id: "maskSecrets", detail: "off" })])).toBe(true)
    expect(unmasksSecrets([item("change", "preference", { id: "maskSecrets", detail: "on" })])).toBe(false)
    expect(unmasksSecrets([item("change", "preference", { id: "strictModel", detail: "off" })])).toBe(false)
  })

  it("offers to replace combos only when one of yours is in the way", () => {
    expect(hasComboConflict([item("keep")])).toBe(true)
    expect(hasComboConflict([item("keep", "provider"), item("add")])).toBe(false)
  })

  it("names the accounts that need a key, and counts a long list", () => {
    const waiting = ["a", "b", "c", "d", "e"].map((account) => ({ provider: "Groq", account }))
    expect(waitingText(undefined)).toBeUndefined()
    expect(waitingText([])).toBeUndefined()
    expect(waitingText(waiting.slice(0, 1))).toBe("1 account needs its key: Groq (a). Use Reconnect in Providers.")
    expect(waitingText(waiting)).toBe(
      "5 accounts need their keys: Groq (a), Groq (b), Groq (c) and 2 more. Use Reconnect in Providers.",
    )
  })

  it("reads a file saved with a byte order mark, and refuses what is not JSON", () => {
    expect(readSettings('\uFEFF{"kind":"cannonbolt.settings"}')).toEqual({ file: { kind: "cannonbolt.settings" } })
    expect(readSettings("not json")).toEqual({ error: "This is not a CannonBolt settings file." })
  })
})

it("an imported account says that it needs you, and is not counted as active", () => {
  const account = { enabled: true, hasKey: false, state: "needs-key", waitsForUser: "no-key" as const }
  expect(accountStatus(account)).toBe("Needs you · Not signed in here")
  expect(accountMatchesFilter(account, "active")).toBe(false)
})

it("the dialog exports, previews, imports and says what went wrong", () => fixture("settings-file-dialog"), 60_000)

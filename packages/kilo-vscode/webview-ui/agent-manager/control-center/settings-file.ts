// kilocode_change - new file (CannonBolt GW-038): what an import of settings would do, in words
export interface ImportItem {
  area: "combo" | "provider" | "account" | "models" | "preference"
  id: string
  name: string
  /** keep: yours stays although the file has another. skip: it can't be taken over. */
  action: "add" | "change" | "keep" | "skip"
  detail?: string
}

/** The answer to "settings.import". Without `applied` it is a preview: nothing changed. */
export interface ImportResult {
  applied: boolean
  items: ImportItem[]
  /** After an import: the accounts this PC has no key for. */
  waiting?: { provider: string; account: string }[]
}

/** The answer to "settings.export". Not saved: you closed the save dialog. */
export interface ExportResult {
  saved: boolean
  path?: string
}

/** Larger than any real export; it stops a wrong file from being read whole. */
export const MAX_FILE_BYTES = 5_000_000

const AREAS: Record<ImportItem["area"], string> = {
  combo: "Combo",
  provider: "Provider",
  account: "Account",
  models: "Models",
  preference: "Setting",
}
export const areaLabel = (item: ImportItem): string => AREAS[item.area] ?? item.area

const GROUPS: { action: ImportItem["action"]; title: string }[] = [
  { action: "add", title: "Will be added" },
  { action: "change", title: "Will change" },
  { action: "keep", title: "Yours stays" },
  { action: "skip", title: "Can't be imported" },
]

/** The preview's lists, in the order they matter; empty ones left out. */
export const importGroups = (items: ImportItem[]) =>
  GROUPS.map((group) => ({ ...group, items: items.filter((item) => item.action === group.action) })).filter(
    (group) => group.items.length > 0,
  )

/** How many things an import would add or change. */
export const importChanges = (items: ImportItem[]): number =>
  items.filter((item) => item.action === "add" || item.action === "change").length

export const countText = (count: number, word: string): string => `${count} ${word}${count === 1 ? "" : "s"}`

/** Whether the file sends prompts out unmasked from now on: worth more than a line in the list. */
export const unmasksSecrets = (items: ImportItem[]): boolean =>
  items.some((item) => item.area === "preference" && item.id === "maskSecrets" && item.detail === "off")

/** Whether a combo of yours stands in the way of one in the file. */
export const hasComboConflict = (items: ImportItem[]): boolean =>
  items.some((item) => item.area === "combo" && item.action === "keep")

/** Which accounts still need a key: the first few by name, the rest counted. */
export function waitingText(waiting: ImportResult["waiting"]): string | undefined {
  if (!waiting?.length) return undefined
  const names = waiting.slice(0, 3).map((item) => `${item.provider} (${item.account})`)
  const rest = waiting.length - names.length
  const list = rest ? `${names.join(", ")} and ${rest} more` : names.join(", ")
  const need = waiting.length === 1 ? "needs its key" : "need their keys"
  return `${countText(waiting.length, "account")} ${need}: ${list}. Use Reconnect in Providers.`
}

/** The file's contents, or a sentence saying why it can't be used. */
export function readSettings(text: string): { file: unknown } | { error: string } {
  try {
    return { file: JSON.parse(text.replace(/^\uFEFF/, "")) }
  } catch {
    return { error: "This is not a CannonBolt settings file." }
  }
}

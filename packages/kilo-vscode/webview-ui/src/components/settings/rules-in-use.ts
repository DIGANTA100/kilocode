// kilocode_change - new file (CannonBolt AG-013): rows for the "Rules in use" list in the Rules subtab.
export type LoadedRule = { path: string; scope: "project" | "global" }
export type RuleRow = LoadedRule & { name: string; folder: string }

/** Project rules first, then global ones; within each, the order the agent reads them. */
export function ruleRows(loaded: readonly LoadedRule[]): RuleRow[] {
  const row = (item: LoadedRule): RuleRow => {
    const cut = Math.max(item.path.lastIndexOf("/"), item.path.lastIndexOf("\\"))
    return { ...item, name: item.path.slice(cut + 1), folder: cut > 0 ? item.path.slice(0, cut) : "" }
  }
  return [
    ...loaded.filter((item) => item.scope === "project"),
    ...loaded.filter((item) => item.scope !== "project"),
  ].map(row)
}

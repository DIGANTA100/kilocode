// kilocode_change - new file (CannonBolt UX-010): what the provider manager's grid shows, so an empty grid always says why

/**
 * - `loading`: the first list hasn't arrived yet.
 * - `failed`: Gateway-Lite didn't give the list; the error says why and Retry asks again.
 * - `none`: Gateway-Lite answered with no providers at all.
 * - `no-match`: there are providers, but none matches the search.
 * - `list`: the grid.
 */
export type ProviderListView = "loading" | "failed" | "none" | "no-match" | "list"

export function providerListView(input: {
  total: number
  visible: number
  loaded: boolean
  loadError: string
}): ProviderListView {
  // A list already shown stays shown when a later refresh fails: the notice above it says so.
  if (input.total > 0) return input.visible > 0 ? "list" : "no-match"
  if (input.loadError) return "failed"
  return input.loaded ? "none" : "loading"
}

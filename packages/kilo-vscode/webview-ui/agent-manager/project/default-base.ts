type Store = {
  defaultBaseBranch: () => string | undefined
  localStats: () => { branch?: string } | undefined
}

export function defaultBase(store: Store, active: boolean, branch: string | undefined) {
  // kilocode_change - CannonBolt: a folder without a branch reports an empty one
  return store.defaultBaseBranch() ?? (store.localStats()?.branch || (active ? branch : undefined))
}

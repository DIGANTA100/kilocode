/** Opening the Control Center from anywhere in the Agent Manager webview. */

export type ControlCenterTab = "providers" | "combos" | "usage"

export const CONTROL_CENTER_EVENT = "cannonbolt:control-center:open"
/** Older entry point that opens the providers tab. */
export const PROVIDERS_EVENT = "cannonbolt:providers:open"
/** The Providers window read the providers again: the sidebar shows the change at once. */
export const PROVIDERS_CHANGED_EVENT = "cannonbolt:providers:changed" // kilocode_change (CannonBolt PV-021)
/** Strict mode was switched: the composer's model menu follows at once. */
export const STRICT_EVENT = "cannonbolt:strict" // kilocode_change (CannonBolt IQ-018)
/** Set on the document element while a Control Center host is mounted. */
export const CONTROL_CENTER_FLAG = "cbControlCenter"

const tabs: ControlCenterTab[] = ["providers", "combos", "usage"]

export function controlCenterTabOf(event: Event): ControlCenterTab {
  const tab = (event as CustomEvent<{ tab?: unknown } | undefined>).detail?.tab
  return tabs.includes(tab as ControlCenterTab) ? (tab as ControlCenterTab) : "providers"
}

export function openControlCenter(tab: ControlCenterTab = "providers") {
  window.dispatchEvent(new CustomEvent(CONTROL_CENTER_EVENT, { detail: { tab } }))
}

/** Whether this webview hosts a Control Center that `openControlCenter` would open. */
export const controlCenterAvailable = () => document.documentElement.dataset[CONTROL_CENTER_FLAG] === "on"

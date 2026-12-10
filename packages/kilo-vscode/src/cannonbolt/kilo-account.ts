// kilocode_change - new file (CannonBolt AG-008): Kilo's account features are off in CannonBolt.
//
// CannonBolt is a $0 product: every model goes through Gateway-Lite with the user's own accounts.
// Kilo's cloud sign-in, credit balance, remote control, session sharing and cloud sessions have no
// place in it, so each place upstream shows them checks this one switch. The upstream code stays
// in place, which keeps merges from Kilo small. Nothing here imports vscode, so the webview imports
// it too. Notifications stay: without a Kilo sign-in the agent's CLI only returns local notices.

/** Kilo account, credits, remote control, sharing and cloud sessions. */
export const KILO_ACCOUNT_FEATURES: boolean = false

/** The value when Kilo's account features are on, otherwise undefined (hides an optional action). */
export function kiloAccountOnly<T>(value: T): T | undefined {
  return KILO_ACCOUNT_FEATURES ? value : undefined
}

/** Local slash commands that only work with a Kilo account. */
export const KILO_ACCOUNT_SLASH_COMMANDS: ReadonlySet<string> = new Set(["remote"])

/** The core extension's command that opens Providers in the Control Center. */
export const OPEN_PROVIDERS_COMMAND = "cannonbolt.providers.open"

/** Shown when autocomplete stops because its provider refused the request (402, 401 or 403). */
export const AUTOCOMPLETE_PAUSED_MESSAGE =
  "CannonBolt AI Autocomplete is paused: the provider behind it refused the request. Its account may be out of credit, or its key may be missing or invalid. Check it in Providers."
export const OPEN_PROVIDERS_ACTION = "Open Providers"

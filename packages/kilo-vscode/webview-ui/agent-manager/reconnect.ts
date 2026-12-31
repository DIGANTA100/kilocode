// kilocode_change - new file (CannonBolt PV-021): signing in again, into the same account

/** The providers you sign in to; every other one takes an API key. */
const SIGN_INS = new Set(["openai-codex", "grok-build", "antigravity", "github-copilot", "cursor", "codebuddy-intl"])

export interface ReconnectAccount {
  id: string
  /** Why the account waits for you, from /admin/providers. */
  waitsForUser?: string
  /** CodeBuddy takes both: this account holds an API key, not a sign-in. */
  apiKey?: boolean
}

/** The account a new sign-in or key goes into. It keeps its id, so also its priority and combo steps. */
export interface ReconnectTarget {
  providerId: string
  accountId: string
  /** The account as its row names it. */
  name: string
  how: "sign-in" | "key"
}

/** Whether a new sign-in or key is what the account waits for. More credit is bought at the provider. */
export const needsReconnect = (account: ReconnectAccount): boolean =>
  account.waitsForUser === "expired" || account.waitsForUser === "banned" || account.waitsForUser === "no-key"

export function reconnectTarget(providerId: string, account: ReconnectAccount, name: string): ReconnectTarget {
  const how = SIGN_INS.has(providerId) && !account.apiKey ? "sign-in" : "key"
  return { providerId, accountId: account.id, name, how }
}

export type SaveSignIn = {
  action: "account.add" | "account.patch"
  accountId?: string
  payload: Record<string, unknown>
}

/** How a finished sign-in is saved: into the account being reconnected, otherwise as the new account `fresh`. */
export function signInRequest(
  target: ReconnectTarget | undefined,
  providerId: string,
  signIn: { key: string; identifier?: string },
  fresh: Record<string, unknown>,
): SaveSignIn {
  const identifier = signIn.identifier ? { identifier: signIn.identifier } : {}
  if (target?.providerId === providerId)
    return { action: "account.patch", accountId: target.accountId, payload: { key: signIn.key, ...identifier } }
  return { action: "account.add", payload: { ...fresh, ...identifier, key: signIn.key } }
}

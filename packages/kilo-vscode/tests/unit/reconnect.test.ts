// kilocode_change - new file (CannonBolt PV-021): a signed-out account shows it, and signs in again as itself
import { describe, expect, it, test } from "bun:test"
import { gatewayStatus } from "../../webview-ui/agent-manager/control-center/format"
import { attentionText } from "../../webview-ui/agent-manager/provider-health"
import { needsReconnect, reconnectTarget, signInRequest } from "../../webview-ui/agent-manager/reconnect"
import { fixture } from "../fixtures/run"

const account = (waitsForUser?: "expired" | "banned" | "out-of-credit" | "retired" | "no-key", enabled = true) => ({
  id: "a",
  label: "A",
  enabled,
  hasKey: true,
  waitsForUser,
})

describe("the sidebar's Gateway-Lite pill", () => {
  it("turns amber and counts the accounts that wait for you", () => {
    const one = [{ accounts: [account("expired"), account()] }, { accounts: [account()] }]
    expect(gatewayStatus(one, false)).toEqual({ state: "attention", text: "1 account needs you" })
    const more = [{ accounts: [account("expired"), account("out-of-credit")] }, { accounts: [account("retired")] }]
    expect(gatewayStatus(more, false)).toEqual({ state: "attention", text: "3 accounts need you" })
    expect(gatewayStatus(one, true).state).toBe("offline")
  })

  it("leaves out what you turned off yourself", () => {
    expect(attentionText([{ accounts: [account("expired", false)] }])).toBeUndefined()
    expect(attentionText([{ enabled: false, accounts: [account("expired")] }])).toBeUndefined()
    expect(gatewayStatus([{ accounts: [account("expired", false), account()] }], false)).toEqual({
      state: "online",
      text: "1 provider · 1 account",
    })
  })
})

describe("Reconnect", () => {
  it("is offered when a new sign-in or key helps", () => {
    expect(needsReconnect(account("expired"))).toBe(true)
    expect(needsReconnect(account("banned"))).toBe(true)
    expect(needsReconnect(account("no-key"))).toBe(true) // imported without its key (GW-038)
    expect(needsReconnect(account("out-of-credit"))).toBe(false)
    expect(needsReconnect(account("retired"))).toBe(false)
    expect(needsReconnect(account())).toBe(false)
  })

  it("asks for what the account holds: a sign-in or a key", () => {
    expect(reconnectTarget("openai-codex", account("expired"), "me")).toEqual({
      providerId: "openai-codex",
      accountId: "a",
      name: "me",
      how: "sign-in",
    })
    expect(reconnectTarget("groq", account("expired"), "me").how).toBe("key")
    expect(reconnectTarget("codebuddy-intl", account("expired"), "me").how).toBe("sign-in")
    expect(reconnectTarget("codebuddy-intl", { ...account("expired"), apiKey: true }, "me").how).toBe("key")
  })

  it("saves into the same account, and only for its own provider", () => {
    const target = reconnectTarget("cursor", account("expired"), "me")
    const signIn = { key: "k", identifier: "me@example.test" }
    const fresh = { label: "New", priority: 2 }
    expect(signInRequest(target, "cursor", signIn, fresh)).toEqual({
      action: "account.patch",
      accountId: "a",
      payload: { key: "k", identifier: "me@example.test" },
    })
    const added = { action: "account.add", payload: { ...fresh, ...signIn } } as const
    expect(signInRequest(target, "antigravity", signIn, fresh)).toEqual(added)
    expect(signInRequest(undefined, "cursor", signIn, fresh)).toEqual(added)
    expect(signInRequest(undefined, "cursor", { key: "k", identifier: "" }, fresh).payload).toEqual({
      ...fresh,
      key: "k",
    })
  })
})

test(
  "every provider reconnects into the same account, from the Providers window",
  () => fixture("providers-reconnect"),
  60_000,
)

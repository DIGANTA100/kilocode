// kilocode_change - new file (CannonBolt AG-008): Kilo's account features stay off.
import { describe, expect, it } from "bun:test"
import { readFileSync } from "node:fs"
import { join } from "node:path"
import { createRoot } from "solid-js"
import {
  KILO_ACCOUNT_FEATURES,
  KILO_ACCOUNT_SLASH_COMMANDS,
  OPEN_PROVIDERS_COMMAND,
  AUTOCOMPLETE_PAUSED_MESSAGE,
  AUTOCOMPLETE_HOSTED_MESSAGE,
  AUTOCOMPLETE_SETTINGS_TAB,
  AUTOCOMPLETE_USABLE_PROVIDERS,
  kiloAccountOnly,
} from "../../src/cannonbolt/kilo-account"
import { useSlashCommand } from "../../webview-ui/src/hooks/useSlashCommand"
import { DEFAULT_AUTOCOMPLETE_MODEL, getAutocompleteModel } from "../../src/shared/autocomplete-models"

const root = join(import.meta.dir, "..", "..")
const read = (file: string) => readFileSync(join(root, file), "utf8")

describe("Kilo account features", () => {
  it("are off, and optional Kilo actions are hidden", () => {
    expect(KILO_ACCOUNT_FEATURES).toBe(false)
    expect(kiloAccountOnly(() => undefined)).toBeUndefined()
  })

  it("leave no /remote slash command", () => {
    const ctx = createRoot((dispose) => ({
      dispose,
      slash: useSlashCommand(
        { postMessage: () => undefined, onMessage: () => () => undefined },
        { action: () => undefined, enabled: () => true },
      ),
    }))
    const names = ctx.slash.commands().map((command) => command.name)
    ctx.dispose()
    expect(names).toContain("settings")
    for (const name of KILO_ACCOUNT_SLASH_COMMANDS) expect(names).not.toContain(name)
  })

  it("send autocomplete problems to Providers, never to Kilo credits", () => {
    expect(OPEN_PROVIDERS_COMMAND).toBe("cannonbolt.providers.open")
    expect(AUTOCOMPLETE_PAUSED_MESSAGE).not.toMatch(/credits|sign in|kilo/i)
    const manager = read("src/services/autocomplete/AutocompleteServiceManager.ts")
    const guard = manager.indexOf("if (!KILO_ACCOUNT_FEATURES)")
    expect(guard).toBeGreaterThan(-1)
    expect(guard).toBeLessThan(manager.indexOf("https://app.kilo.ai/credits"))
  })

  it("hide the Profile command from the Command Palette", () => {
    const manifest = JSON.parse(read("package.json")) as {
      contributes: { menus: { commandPalette: Array<{ command: string; when?: string }> } }
    }
    const palette = manifest.contributes.menus.commandPalette
    for (const command of [
      "cannonbolt.agent.profileButtonClicked",
      "cannonbolt.agent.sidebarTitle.profileButtonClicked",
    ]) {
      expect(palette.find((item) => item.command === command)?.when).toBe("false")
    }
  })

  // Each place upstream Kilo shows a sign-in, balance or cloud feature keeps its guard. An upstream
  // merge that rewrites one of these lines fails here instead of bringing the screen back.
  it.each([
    ["webview-ui/agent-manager/ProjectsSection.tsx", "<Show when={KILO_ACCOUNT_FEATURES}>"],
    [
      "webview-ui/src/components/settings/ProvidersTab.tsx",
      "KILO_ACCOUNT_FEATURES && !disabledIds().has(KILO_PROVIDER_ID)",
    ],
    ["webview-ui/src/components/settings/ProviderSelectDialog.tsx", "!KILO_ACCOUNT_FEATURES"],
    ["webview-ui/src/components/settings/ExperimentalTab.tsx", "<Show when={KILO_ACCOUNT_FEATURES}>"],
    ["webview-ui/agent-manager/WorktreeItem.tsx", "kiloAccountOnly(props.onContinueInCloud)"],
    ["webview-ui/src/components/chat/ErrorDisplay.tsx", "KILO_ACCOUNT_FEATURES && isSignedOutError"],
    ["webview-ui/src/components/chat/ErrorDisplay.tsx", "KILO_ACCOUNT_FEATURES && isUnauthorizedPaidModelError"],
    ["webview-ui/src/components/chat/ErrorDisplay.tsx", "KILO_ACCOUNT_FEATURES && isUnauthorizedPromotionLimitError"],
    ["webview-ui/src/components/chat/MessageList.tsx", "<Show when={KILO_ACCOUNT_FEATURES}>"],
    ["webview-ui/src/components/chat/SidebarTopBar.tsx", 'KILO_ACCOUNT_FEATURES || action.key !== "profile"'],
    ["webview-ui/src/components/history/HistoryView.tsx", 'KILO_ACCOUNT_FEATURES || source !== "cloud"'],
    ["webview-ui/src/components/speech-to-text/useSpeechToText.ts", "actions: KILO_ACCOUNT_FEATURES"],
    ["src/extension.ts", "if (sessionId && !KILO_ACCOUNT_FEATURES) return"],
    ["webview-ui/src/components/settings/IndexingTab.tsx", "KILO_ACCOUNT_FEATURES && (!!server.profileData()"],
  ])("keep the guard in %s", (file, guard) => {
    expect(read(file).replace(/\s+/g, " ")).toContain(guard.replace(/\s+/g, " "))
  })
})

// CannonBolt SC-027: autocomplete says where the code around the cursor goes.
describe("Autocomplete's destination", () => {
  type Setting = { enumDescriptions: string[]; description: string }
  const settings = () =>
    (JSON.parse(read("package.json")) as { contributes: { configuration: { properties: Record<string, Setting> } } })
      .contributes.configuration.properties

  it("is never described as going through CannonBolt Gateway", () => {
    const { "cannonbolt.agent.autocomplete.provider": provider, "cannonbolt.agent.autocomplete.model": model } =
      settings()
    for (const text of [...provider.enumDescriptions, ...model.enumDescriptions])
      expect(text).not.toContain("CannonBolt Gateway")
    expect(provider.description).toContain("does not go through CannonBolt Gateway yet")
    // The hosted default makes no suggestions; Mistral sends code to Mistral with the user's key.
    expect(provider.enumDescriptions[0]).toContain("makes no suggestions")
    expect(provider.enumDescriptions[1]).toContain("sent to Mistral")
    expect(model.enumDescriptions[1]).toContain("sent to Mistral")
    expect(read("src/services/autocomplete/AutocompleteStatusBar.ts")).not.toContain('"CannonBolt Gateway"')
    expect(AUTOCOMPLETE_USABLE_PROVIDERS).toBe("Mistral (with your API key)")
  })

  it("sends a refused hosted default to Mistral, and other refusals to Providers", () => {
    // The default has no direct provider: it is the hosted service the hosted message is about.
    expect(DEFAULT_AUTOCOMPLETE_MODEL.directProvider).toBeUndefined()
    expect(getAutocompleteModel(undefined, undefined).directProvider).toBeUndefined()
    expect(getAutocompleteModel("mistral", "codestral-2508").directProvider).toBe("mistral")
    expect(AUTOCOMPLETE_HOSTED_MESSAGE).not.toMatch(/credits|sign in|kilo/i)
    expect(AUTOCOMPLETE_HOSTED_MESSAGE).toContain("Choose Mistral in the autocomplete settings")
    expect(AUTOCOMPLETE_SETTINGS_TAB).toBe("autocomplete")
    const manager = read("src/services/autocomplete/AutocompleteServiceManager.ts")
    const hosted = manager.indexOf("AUTOCOMPLETE_HOSTED_MESSAGE, OPEN_AUTOCOMPLETE_SETTINGS_ACTION")
    expect(hosted).toBeGreaterThan(manager.indexOf("if (!KILO_ACCOUNT_FEATURES)"))
    expect(hosted).toBeLessThan(manager.indexOf("showWarningMessage(AUTOCOMPLETE_PAUSED_MESSAGE"))
    expect(manager).toContain('executeCommand("cannonbolt.agent.settingsButtonClicked", AUTOCOMPLETE_SETTINGS_TAB)')
  })
})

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
  kiloAccountOnly,
} from "../../src/cannonbolt/kilo-account"
import { useSlashCommand } from "../../webview-ui/src/hooks/useSlashCommand"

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
